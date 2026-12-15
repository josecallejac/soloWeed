import { logout } from "./actions";

export function LogoutButton() {
  return (
    <form action={logout}>
      <button
        className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white/85 transition-colors hover:border-[#74A662] hover:text-[#86B874] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#74A662]"
        type="submit"
      >
        Cerrar sesión
      </button>
    </form>
  );
}
