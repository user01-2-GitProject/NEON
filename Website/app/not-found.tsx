import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container">
      <div className="panel">
        <h2>We couldn&apos;t find that page</h2>
        <p className="muted">
          That page or show isn&apos;t here. Check the link for typos, or head
          back home to browse the shows.
        </p>
        <Link href="/" className="btn secondary">
          Back to home
        </Link>
      </div>
    </div>
  );
}
