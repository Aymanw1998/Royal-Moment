// One catalog under its base route: the list, and over it the window of a new
// item or of an item being edited. Old edit addresses (/:id/edit) move to /:id.
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { CATALOGS } from "./catalogs";
import CatalogList from "./CatalogList";
import CatalogDialog from "./CatalogDialog";

const OldEdit = ({ catalog }) => <Navigate to={`${catalog.path}/${useParams().id}`} replace />;

export default function CatalogRoutes({ kind }) {
  const catalog = CATALOGS[kind];
  return (
    <Routes>
      <Route element={<CatalogList catalog={catalog} />}>
        <Route index element={null} />
        <Route path="new" element={<CatalogDialog key="new" catalog={catalog} />} />
        <Route path=":id" element={<CatalogDialog key="edit" catalog={catalog} />} />
        <Route path=":id/edit" element={<OldEdit catalog={catalog} />} />
      </Route>
    </Routes>
  );
}
