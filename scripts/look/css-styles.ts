// Styles (/styles), both halves: a card for each style, with its picture and after it what is known of it. A picture of a style (.face) is
// also on the page of the series.
export const CSS_STYLES = `
.face{display:block;aspect-ratio:9/16;border-radius:var(--r);overflow:hidden;background:var(--well)}.face.deck{aspect-ratio:4/5}.face img{width:100%;height:100%;object-fit:cover}
.face.cover{container-type:inline-size;background:var(--g);color:var(--on);display:flex;flex-direction:column;justify-content:space-between;position:relative}.face.cover::before{content:"";position:absolute;width:130%;aspect-ratio:1;border-radius:50%;left:28%;bottom:-22%;background:var(--on);opacity:.09}
.cover>span{position:relative;padding:11cqw 9cqw 0;font-weight:600;line-height:1.14;letter-spacing:-.01em;text-wrap:balance;overflow-wrap:anywhere}.cover>svg{position:relative;display:block;margin:0 9cqw 10cqw;fill:var(--on)}.cover rect{opacity:.55}.cover rect:first-child{fill:var(--yel);opacity:1}.cover.g-yellow rect:first-child{fill:var(--red)}.cover>svg{overflow:visible}
.t0>span{font-size:19cqw}.t1>span{font-size:16cqw}.t2>span{font-size:13.5cqw}.t3>span{font-size:11.5cqw}.t4>span{font-size:9.5cqw}.t5>span{font-size:8cqw}
.fine{font:var(--fs)}
/* white cards on a ground that reaches from side to side and down to the bar: on the left of each its picture, and after it all the text. On a
   phone what stands first is beside the picture, and the rest below */
html:has(.st-ground){scrollbar-color:var(--thumb) var(--side)}.step:has(>.st-ground)>.head{margin-bottom:0;padding-bottom:20px}.st-ground{flex:1;padding:24px 0 32px;border-image:conic-gradient(var(--side) 0 0) fill 0/0/0 100vw}main:has(>.step>.st-ground){padding-bottom:0;display:flex;flex-direction:column}.step:has(>.st-ground){flex:1;display:flex;flex-direction:column}.st-ground .empty{background:var(--page);box-shadow:var(--lift);border-radius:16px}.step>.st-ground+.bar.lone{margin-top:0}.step>.st-ground:has(+.bar.lone){margin-bottom:0}.st-ground>*+*{margin-top:24px}
.st-cards{display:grid;gap:16px}.st-cards>article{display:grid;grid-template-columns:148px minmax(0,1fr);gap:28px;align-items:start;padding:20px 24px 20px 20px;border-radius:16px;background:var(--page);box-shadow:var(--lift);scroll-margin-top:76px}.unread a{padding:5px 0}
.st-tell>.title{display:flex;align-items:flex-start;gap:8px;margin-top:-6px}.st-tell .title h2{flex:1;padding:8px 0 4px;text-wrap:balance}.step .st-tell>p{max-width:none}.st-tell>*+*{margin-top:14px}.st-tell>.title+p{margin-top:0}.st-tell>.facts{margin-top:8px}
.fors{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 28px}.for h3{margin-bottom:2px}.for li{display:flex;gap:8px;padding:2px 0}.for .i{margin-top:2px;color:var(--green)}
.all-of-it a,#series .posts a{display:inline-block;padding:4px 0}
.in-style{display:flex;align-items:center;gap:10px;padding:4px 4px 4px 14px}.in-style b{flex:1;font:var(--fm);min-width:0}.in-style .i{color:var(--link)}.tint .in-style{background:#fff}.in-style{flex-wrap:wrap}.in-style>.why{order:1;margin:0}
.all-of-it{display:grid;gap:18px;padding-top:4px}.order{list-style:decimal;padding-left:22px;margin-top:4px}.order li{padding:3px 0}.dts{display:grid;gap:14px}.dts dt{font-weight:600}.dash li{position:relative;padding-left:14px}.dash li::before{content:"–";position:absolute;left:0}
.hidden-styles li{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:16px;align-items:center;padding:10px 0}body:has(.foot>p) .hidden-styles{padding-bottom:100px}.hidden-styles .acts{margin:0!important}.hidden-styles .face,.hidden-styles b{min-width:0}
[data-group^="style-"] textarea,.read textarea{field-sizing:content;max-height:420px}
.step>.crumb+*{margin-top:4px}.crumb a{display:inline-flex;align-items:center;gap:8px;min-height:32px;font:var(--fm);margin-left:-3px}
@media(max-width:760px){.st-ground{padding:16px 0 24px}.st-cards{gap:12px;margin-inline:-4px}.st-cards>article{display:flow-root;padding:16px}.st-cards>article>.face{float:left;width:104px;margin:0 16px 12px 0}.st-tell .fors,.st-tell>.more{clear:both}.st-tell .title h2{padding:6px 0 4px}
.all-of-it a,#series .posts a,.unread a{padding:10px 0}
.crumb a{min-height:44px}.hidden-styles li{grid-template-columns:44px minmax(0,1fr)}.hidden-styles .acts{grid-column:2}}
@media(max-width:480px){.fors{grid-template-columns:minmax(0,1fr)}}
.g-teal{--g:#0F5661;--on:#FFFFFF}.g-red{--g:#A83A2A;--on:#FFFFFF}.g-night{--g:#1E2C37;--on:#FFFFFF}.g-yellow{--g:#F7C948;--on:#16232C}.g-green{--g:#2C6444;--on:#FFFFFF}.g-blue{--g:#2C5A85;--on:#FFFFFF}.g-brown{--g:#74452A;--on:#FFFFFF}.g-plum{--g:#5F4590;--on:#FFFFFF}
`;
