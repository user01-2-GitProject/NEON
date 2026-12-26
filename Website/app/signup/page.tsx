import LoginForm from "@/components/LoginForm";

export const metadata = { title: "Sign up | NEON", alternates: { canonical: "/signup" } };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  return <LoginForm error={error} next={next} signup />;
}
