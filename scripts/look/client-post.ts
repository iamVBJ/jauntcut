// In the browser, on the pages of posts: copies words, shows another picture of a post, and goes through its slides one by one.
export const POST = `
const spoken = document.getElementById("spoken"); // read out to who can't see the page
for (const b of document.querySelectorAll("[data-copy]")) b.onclick = async () => {
  if (b.dataset.was) return;
  const words = b.querySelector("span") ?? b; // beside its icon, if it has one
  b.dataset.was = words.textContent;
  let fine = true;
  try { await navigator.clipboard.writeText(b.dataset.copy); } catch { fine = false; }
  words.textContent = spoken.textContent = fine ? "Copied" : "Could not copy. Select the text and copy it by hand";
  setTimeout(() => { words.textContent = b.dataset.was; delete b.dataset.was; spoken.textContent = ""; }, fine ? 1600 : 6000);
};
const main = document.querySelector(".big img"), clip = document.querySelector(".big video"), film = [...document.querySelectorAll(".film button")];
const show = (n) => {
  const f = film.find((x) => x.dataset.n === String(n)), still = f?.querySelector("img");
  if (!f) return;
  if (still) { main.src = still.src; main.alt = f.dataset.alt || "Picture " + n; }
  if (clip) { if (still) clip.pause(); clip.hidden = !!still; main.hidden = !still; }
  for (const x of film) x.setAttribute("aria-pressed", x === f);
  const box = main.closest(".big"), at = box.getBoundingClientRect();
  if (at.bottom < 120 || at.top > innerHeight - 120) box.scrollIntoView({ block: "start" }); // asked for from beside or below it
};
for (const b of document.querySelectorAll("[data-n]")) b.onclick = () => show(b.dataset.n);
for (const s of document.querySelectorAll(".swipe")) {
  const track = s.querySelector(".track"), dots = [...s.querySelectorAll(".dots i")], nth = s.querySelector(".nth"), small = [...s.querySelectorAll("[data-slide]")], [back, on] = s.querySelectorAll(".go");
  const at = () => Math.round(track.scrollLeft / track.clientWidth);
  const mark = () => { dots.forEach((d, i) => d.classList.toggle("on", i === at())); small.forEach((b, i) => b.setAttribute("aria-pressed", i === at())); back.setAttribute("aria-disabled", at() <= 0); on.setAttribute("aria-disabled", at() >= dots.length - 1); const says = "Slide " + (at() + 1) + " of " + dots.length; if (nth.textContent !== says) nth.textContent = says; };
  const to = (n) => track.scrollTo({ left: n * track.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  back.onclick = () => to(at() - 1); on.onclick = () => to(at() + 1); small.forEach((b, i) => (b.onclick = () => to(i))); track.onscroll = mark; mark();
}
`;

