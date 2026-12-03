import { redirect } from "next/navigation";
import { devLoginEnabled, getCurrentUser } from "@/lib/auth";

const ERRORS: Record<string, string> = {
  not_member: "Only members of our Discord server can log in.",
  state: "The login took too long or was opened twice. Please try again.",
  discord: "Discord didn't answer as expected. Please try again.",
  not_configured: "Discord login isn't configured on the server yet.",
  dev: "Pick a name of 2–40 letters or numbers.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { error } = await searchParams;
  return (
    <main style={{ maxWidth: 460, marginTop: "10vh" }}>
      <div className="card stack" style={{ textAlign: "center", padding: "2rem" }}>
        <h1>The Ivory Tower of Philadelphia</h1>
        <p className="muted">Who thinks what of whom, month by month.</p>
        {error && <div className="notice error">{ERRORS[error] ?? "Login failed."}</div>}
        <div>
          <a className="btn primary" href="/api/auth/login" style={{ fontSize: "1.05rem", padding: ".6rem 1.2rem" }}>
            Log in with Discord
          </a>
        </div>
      </div>
      {devLoginEnabled() && (
        <form className="card stack" action="/api/auth/dev" method="post" style={{ marginTop: "1rem" }}>
          <strong>Dev login</strong>
          <span className="small muted">Only shown when DEV_LOGIN=true outside production.</span>
          <div className="row">
            <input name="name" placeholder="Test user name" required />
            <label className="inline">
              <input type="checkbox" name="admin" /> admin
            </label>
            <button type="submit">Log in</button>
          </div>
        </form>
      )}
    </main>
  );
}
