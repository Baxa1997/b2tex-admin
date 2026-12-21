import Link from "next/link";

export default function NotFound() {
  return (
    <div className="login">
      <div className="card login-card">
        <div className="eb">404</div>
        <h1 style={{ margin: "8px 0 12px" }}>Page not found</h1>
        <Link className="btn m" href="/login">
          Go to sign in
        </Link>
      </div>
    </div>
  );
}
