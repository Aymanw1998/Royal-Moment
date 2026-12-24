// The pages each user may open: root with no hall chosen has only the halls
// list and the sign-in history; inside a hall root has everything. Those two are
// root's only; the reports are for the address with money; the
// users page is the hall manager's (an employee is sent home). The server
// checks every request; this only keeps the screens to what will work.
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { moneyShown } from "../../utils/moneyShown";
import { useSessionRole } from "../../utils/useSessionRole";

const ROOT_PAGES = ["/halls", "/logins"];

export function HallGate() {
  const { pathname } = useLocation();
  const { root, role, hallId } = useSessionRole();
  if (root && !hallId && !ROOT_PAGES.includes(pathname)) return <Navigate to="/halls" replace />;
  if (!root && ROOT_PAGES.includes(pathname)) return <Navigate to="/" replace />;
  if (!root && role === "employee" && pathname === "/users") return <Navigate to="/" replace />;
  if (pathname === "/reports" && !moneyShown()) return <Navigate to="/" replace />;
  return <Outlet />;
}

export default HallGate;
