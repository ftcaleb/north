import { Caustic } from "@/components/Caustic";
import s from "./login.module.css";

const ERRORS: Record<string, string> = {
  wrong: "That password isn't right.",
  locked: "Too many tries. Wait 15 minutes, then try again.",
  setup: "The Desk isn't set up yet: add DESK_PASSWORD and DESK_SESSION_SECRET in Vercel, then redeploy.",
};

export default async function Login({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  return (
    <main className={s.wrap}>
      <Caustic />
      <form className={`glass ${s.card}`} method="post" action="/api/login">
        <img src="/mark.svg" alt="" width={44} height={44} className={s.mark} />
        <h1 className={s.title}>
          north<span className="serif">desk.</span>
        </h1>
        <p className="muted">the live picture of northtech.africa</p>
        <label className={s.label} htmlFor="password">
          password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={s.input} autoFocus />
        {e && ERRORS[e] && (
          <p role="alert" className={s.error}>
            {ERRORS[e]}
          </p>
        )}
        <button className={s.button} type="submit">
          open the desk
        </button>
      </form>
    </main>
  );
}
