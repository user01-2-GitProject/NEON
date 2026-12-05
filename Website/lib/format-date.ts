// One fixed zone and locale, so the server's HTML matches what the browser
// renders (a bare toLocaleString() broke hydration on every show page).
export function formatStamp(value: string | number | Date) {
  return new Date(value).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Detroit",
  });
}
