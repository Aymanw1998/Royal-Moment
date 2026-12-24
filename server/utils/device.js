// "Chrome · Windows" from a User-Agent header; "" when it says nothing known.
const first = (text, list) => (list.find(([, re]) => re.test(text)) || [""])[0];
const BROWSERS = [["Edge", /Edg(e|A|iOS)?\//], ["Opera", /OPR\/|Opera/], ["Samsung Internet", /SamsungBrowser/], ["Firefox", /Firefox\/|FxiOS/], ["Chrome", /Chrome\/|CriOS/], ["Safari", /Safari\//]];
const SYSTEMS = [["iPhone", /iPhone/], ["iPad", /iPad/], ["Android", /Android/], ["Windows", /Windows/], ["Mac", /Macintosh|Mac OS X/], ["Linux", /Linux/]];

const deviceOf = (userAgent) => {
  const text = String(userAgent || "").slice(0, 500);
  return [first(text, BROWSERS), first(text, SYSTEMS)].filter(Boolean).join(" · ");
};
module.exports = { deviceOf };
