// Whether this address shows money. The server decides (middleware/moneySite)
// and says so on every answer: X-Money: shown | hidden. The sign-in check is
// answered before any screen opens, so the screens just ask moneyShown().
let shown = true;
// headers: of an answer (axios). One without the word (a proxy's error page) changes nothing.
export function noteMoney(headers) {
  const word = headers?.["x-money"];
  if (word === "hidden" || word === "shown") shown = word === "shown";
}
export const moneyShown = () => shown;
