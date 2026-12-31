import LoginForm from "@/components/LoginForm";
import { signupOffer } from "@/lib/plan-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = { title: "Sign up | NEON", alternates: { canonical: "/signup" } };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  // The plans are extra here: signing up works without them.
  const offer = await signupOffer().catch(() => undefined);
  return <LoginForm error={error} next={next} signup offer={offer} />;
}
