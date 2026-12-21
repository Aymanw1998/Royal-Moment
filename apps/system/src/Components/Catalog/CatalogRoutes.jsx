// The screens of one catalog under its base route: the list, a new item,
// an item, and its edit form.
import { Route, Routes } from "react-router-dom";
import { CATALOGS } from "./catalogs";
import CatalogList from "./CatalogList";
import CatalogView from "./CatalogView";
import CatalogForm from "./CatalogForm";

export default function CatalogRoutes({ kind }) {
  const catalog = CATALOGS[kind];
  return (
    <Routes>
      <Route index element={<CatalogList catalog={catalog} />} />
      <Route path="new" element={<CatalogForm catalog={catalog} />} />
      <Route path=":id" element={<CatalogView catalog={catalog} />} />
      <Route path=":id/edit" element={<CatalogForm catalog={catalog} editing />} />
    </Routes>
  );
}
