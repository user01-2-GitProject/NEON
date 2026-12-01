#!/usr/bin/env bash
# Deploy NEON to Google Cloud Run (+ the daily dispatch job on Cloud Scheduler).
# Needs: gcloud signed in, a project with billing, and gcp.env.yaml (never committed),
# made with: scripts/gcp-env.sh .env.production > gcp.env.yaml
set -euo pipefail
PROJECT="${GCP_PROJECT:?set GCP_PROJECT}"
REGION="${GCP_REGION:-us-central1}"
SERVICE="${GCP_SERVICE:-neon-podcasts}"

gcloud config set project "$PROJECT"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com cloudscheduler.googleapis.com

# Cloud Build runs as the default compute service account; it needs run.builder.
NUM="$(gcloud projects describe "$PROJECT" --format "value(projectNumber)")"
gcloud projects add-iam-policy-binding "$PROJECT" --condition=None --quiet \
  --member "serviceAccount:$NUM-compute@developer.gserviceaccount.com" --role roles/run.builder >/dev/null

# --no-cpu-throttling: routes use after() to keep generating once the response
# is sent; Cloud Run would otherwise freeze the CPU. timeout 300 matches maxDuration.
gcloud run deploy "$SERVICE" --source . --quiet --region "$REGION" \
  --allow-unauthenticated --no-cpu-throttling --min-instances 1 \
  --memory 1Gi --cpu 1 --timeout 300 --env-vars-file gcp.env.yaml

URL="$(gcloud run services describe "$SERVICE" --region "$REGION" --format 'value(status.url)')"
echo "Live at: $URL"
echo "Add to Google OAuth redirect URIs: $URL/api/auth/callback/google"

CRON_SECRET="$(grep '^CRON_SECRET:' gcp.env.yaml | sed 's/^CRON_SECRET: *//; s/^"//; s/"$//')"
gcloud scheduler jobs describe neon-dispatch --location "$REGION" >/dev/null 2>&1 \
  && ACTION=update || ACTION=create
gcloud scheduler jobs "$ACTION" http neon-dispatch --location "$REGION" \
  --schedule "0 8 * * *" --time-zone UTC --http-method GET \
  --uri "$URL/api/cron/dispatch" --headers "Authorization=Bearer $CRON_SECRET" \
  --attempt-deadline 320s
