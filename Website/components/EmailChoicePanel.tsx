import { auth } from "@/auth";
import { EmailRemoveForm, EmailSwitch } from "@/components/EmailChoice";
import { sql } from "@/lib/db";
import { getEmailChoice, type EmailSource } from "@/lib/email-list";
import { sanitizeError } from "@/lib/errors";
import { subscriberEmail } from "@/lib/subscriptions";

/** One click for someone signed in; a box to type an address in for everyone else. */
export async function EmailChoicePanel({ source }: { source: EmailSource }) {
  const email = subscriberEmail(await auth());
  if (!email) return <EmailRemoveForm />;
  let choice;
  try {
    choice = await getEmailChoice(sql, email);
  } catch (error) {
    // Never show "not on the list" when we couldn't look: the typed box still works.
    sanitizeError(error, "email choice");
    return <EmailRemoveForm />;
  }
  return <EmailSwitch email={email} choice={choice} source={source} />;
}

