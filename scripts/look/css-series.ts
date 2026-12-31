// Series (/series): sets of videos with one name, one style and a number each.
export const CSS_SERIES = `
#series>*+*{margin-top:24px}#series>.rows>li{display:grid;grid-template-columns:104px minmax(0,1fr);gap:24px;align-items:start;padding:20px 0}#series>.rows>li:first-child{padding-top:4px}#series>.rows>li>div>*+*{margin-top:8px}#series>.rows h2+p{margin-top:2px}#series .rows .acts{margin-top:14px}#series .pair{max-width:460px;margin-top:14px}
#series .face.none{display:grid;place-items:center;background:var(--pane);color:var(--slate)}#series>.rows a:has(>.face){border-radius:var(--r);display:block}.next-is b{font-weight:500}#series ul.posts{display:flex;flex-wrap:wrap;gap:0 24px}#series ul.posts,#series h2+p+p{margin-top:2px}#series ul.posts span{font:var(--fs);white-space:nowrap}
.looks legend{margin-bottom:8px}.looks>div{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:16px 14px;max-width:940px}.looks label{display:flex;flex-direction:column;gap:8px;cursor:pointer;min-width:0;border-radius:var(--r);position:relative}.looks b{font:var(--fsm)}
.looks label:hover .face{box-shadow:0 0 0 2px #fff,0 0 0 4px var(--line2)}.looks label:has(:checked) .face{box-shadow:0 0 0 2px #fff,0 0 0 5px var(--green)}.looks label:has(:checked) b{color:var(--green)}.looks label:has(:focus-visible) .face{outline:3px solid var(--yel);outline-offset:6px}
.first-series>*+*{margin-top:16px}
@media(max-width:760px){#series>.rows>li{grid-template-columns:72px minmax(0,1fr);gap:12px}.looks>div{grid-template-columns:repeat(auto-fill,minmax(100px,1fr))}#series .used{flex-basis:100%}}
`;
