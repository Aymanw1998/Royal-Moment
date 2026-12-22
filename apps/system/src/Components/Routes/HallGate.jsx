// The pages each user may open: root with no hall chosen has only the halls
// list; inside a hall root has everything. The halls list is root's only; the
// users page is the hall manager's (an employee is sent home). The server
// checks every request; this only keeps the screens to what will work.
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useSessionRole } from "../../utils/useSessionRole";

export function HallGate() {
  const { pathname } = useLocation();
  const { root, role, hallId } = useSessionRole();
  if (root && !hallId && pathname !== "/halls") return <Navigate to="/halls" replace />;
  if (!root && pathname === "/halls") return <Navigate to="/" replace />;
  if (!root && role === "employee" && pathname === "/users") return <Navigate to="/" replace />;
  return <Outlet />;
}

export default HallGate;
