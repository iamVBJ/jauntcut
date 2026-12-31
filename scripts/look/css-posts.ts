// The list of posts (/), the page of one post (/post/…), the last step (Final files), and the page of views that is put away (later.ts).
export const CSS_POSTS = `
/* a post as a card: all of it leads to the post, its button to what is next */
.card{display:block;color:inherit;font-weight:inherit;min-width:0}.card:hover{color:inherit}.card:hover h3{color:var(--green)}.card::after{content:"";position:absolute;inset:0;border-radius:var(--r)}.card:focus-visible{outline:none;box-shadow:none}.card:focus-visible::after{outline:3px solid var(--yel);outline-offset:5px;box-shadow:0 0 0 6px var(--ink)}
.card h3{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.making{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,400px),1fr));gap:20px}
.m{position:relative;display:grid}article.m{grid-template-columns:auto minmax(0,1fr);grid-template-rows:1fr auto;gap:14px 20px;padding:16px;background:#fff;border-radius:12px;box-shadow:0 0 0 1px var(--line2)}article.m:hover{box-shadow:0 0 0 1px var(--edge)}article.m .card::after{border-radius:12px}article.m .pic{grid-row:1/3}
.m .says{display:flex;flex-direction:column;gap:8px;min-width:0}.m .does{position:relative;z-index:1;align-self:end}.m .does .b{width:100%}.m .way7{margin-top:auto}
.pic{position:relative;flex:none;align-self:start;border-radius:6px;overflow:hidden;background:var(--shell)}.pic>:not(.mark){width:124px;height:220px;object-fit:cover;object-position:top;border-radius:0}.pic.deck>:not(.mark){height:155px}.m .words{font:var(--fsm);padding:12px 10px;hyphens:auto}
.pic .mark{position:absolute;left:8px;bottom:8px;width:28px;height:28px;border-radius:50%;background:var(--shell);display:grid;place-items:center}.mark::before{content:"";border:solid transparent;border-width:5px 0 5px 8px;border-left-color:#fff;margin-left:2px}
.st{display:flex;gap:8px}.st .i{margin-top:3px;color:var(--slate)}.st.bad .i{color:#86490F}.bar .st .i{margin-top:0}
.done .pic>:not(.mark){width:104px;height:185px}.done .pic.deck>:not(.mark){height:130px}

/* the page: grounds from edge to edge, and what is out is small */
.head.posts{margin-bottom:20px}.posts>section{padding-block:28px}.posts>section+.done,.posts>.soon+section{padding-top:32px}.posts>.done+.soon,.posts>.out,.posts>.lost{border-top:1px solid var(--line)}.posts>:not(.tint):first-child{padding-top:4px}
.posts h2 .n{font:var(--fb);color:var(--slate);margin-left:4px}.posts h2+.making{margin-top:16px}.posts h2+.rows{margin-top:4px}.posts .more{margin-top:8px}
.gh{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.soon li{padding-block:10px}.soon li>div{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px}.soon li>div a{min-height:32px;display:inline-flex;align-items:center}.soon li a{color:var(--ink);font-weight:400}.soon li a:hover{color:var(--green)}.soon .act .b{flex-direction:row-reverse}.soon small{display:inline-flex;align-items:center;gap:7px;color:var(--slate)}
.m.small{grid-template:none/auto minmax(0,1fr) auto auto;align-items:center;gap:4px 18px;padding-block:10px}.m.small .pic{align-self:center;border-radius:4px}.m.small .pic>:not(.mark),.m.small .deck>:not(.mark){width:44px;height:56px}.m.small .words{font-size:0;padding:0}.m.small .mark{display:none}.m.small h3{font:var(--fm);-webkit-line-clamp:2}.m.small .fix{font:var(--fs);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.out .m.small{grid-template-columns:auto minmax(0,1fr) auto}.rows>.m.small:first-child{padding-top:10px}.posts .dash li{color:var(--slate)}

/* how far it is: one part for each step */
.bars{display:flex;gap:2px;margin-bottom:6px}.bars i,.track7 li::before{content:"";flex:1;height:8px;border-radius:2px;background:var(--well)}.bars .done,.track7 .done::before{background:var(--done)}.bars .here,.track7 .here::before{background:var(--yel);box-shadow:inset 0 0 0 1px var(--ink)}.way7 small{color:var(--slate)}
.track7{display:flex;gap:2px}.track7 li{flex:1 1 0;min-width:0;display:flex;flex-direction:column}.track7 li::before{flex:none;height:10px}.track7 li:first-child::before{border-radius:5px 2px 2px 5px}.track7 li:last-child::before{border-radius:2px 5px 5px 2px}
.track7 li>:is(a,.at){font:var(--fs);color:var(--slate);min-height:32px;padding-top:6px;white-space:nowrap}.track7 li>a{color:var(--green)}.track7 .here>:is(a,.at){color:var(--ink);font-weight:600}.along>.soft{display:none}

/* one post */
.work>.head:not(:has(.lead)){margin-bottom:4px;flex-wrap:nowrap;align-items:flex-start}.work>.head:not(:has(.lead)) h1{min-width:0;flex:1 1 0}.work>.head:not(:has(.lead))>.acts{flex:none;width:auto}.work>.along{margin-top:20px}.work>.along+*{margin-top:28px}
.seen{display:grid;grid-template-columns:auto minmax(0,1fr);gap:20px;align-items:start}.seen .big{justify-content:flex-start;width:360px}.seen.deck .big{width:480px}.seen .film{margin:0;justify-content:start}.work>.big{justify-content:flex-start}.work>.big .words{aspect-ratio:auto;width:min(100%,480px);min-height:200px}.work>.facts+:is(.big,.seen,.swipe){margin-top:24px}
.aside>section+section{margin-top:28px;padding-top:24px;border-top:1px solid var(--line)}.aside>section>*+*{margin-top:12px}.aside>section>h2+*{margin-top:8px}.aside>section>*+h3{margin-top:20px}.aside>section>h3+.todo{margin-top:0}.aside>section>*+h2{margin-top:28px}
.todo>li{display:flex;gap:14px;padding:12px 0;border-bottom:1px solid var(--line)}.todo>li:last-child{border-bottom:0}.todo button{min-width:36px;min-height:32px;padding:0 6px;font:var(--fsm);text-align:center;color:var(--red);background:var(--redt);border-radius:6px;align-self:start;margin:-4px 0}.todo button:hover{background:var(--red);color:#fff}.todo i{font-style:normal;min-width:36px;text-align:center}.todo i:empty{display:none}
.parts li{display:grid;grid-template-columns:18px minmax(0,2fr) minmax(0,3fr);gap:12px;padding:10px 0;border-bottom:1px solid var(--line);align-items:start}.parts li:last-child{border-bottom:0}.parts .i{color:var(--slate);margin-top:3px}.parts b{font-weight:500}.parts span{color:var(--slate)}.parts .bad span{color:var(--red)}
.posted-on{position:relative;padding-left:30px}.posted-on .i{position:absolute;left:0;top:2px;color:var(--slate)}.posted-on b{margin-right:10px}.posted-on span{color:var(--slate)}.aside .rows>li:has(.posted-on):last-child{padding-bottom:0}.does>.b.text:only-child,.acts>.b.text:only-child,.acts>.act:only-child>.b.text{margin-left:-10px}

/* posting by hand */
.reach{position:relative}.swipe{max-width:480px}.swipe.filmed{max-width:none;display:grid;grid-template-columns:480px minmax(0,1fr);gap:0 20px;align-items:start}.filmed>.film{margin:0;justify-content:start;grid-area:1/2/3/3}.filmed>.nth{grid-column:1}.filmed>.dots{display:none}.track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;border-radius:6px}.track::-webkit-scrollbar{display:none}.track img{width:100%;flex:none;scroll-snap-align:start}
.swipe .go{position:absolute;top:calc(50% - 22px);width:44px;height:44px;border-radius:50%;background:#ffffffeb;color:var(--ink);font:700 20px/1 system-ui;text-align:center}.go.back{left:10px}.go.on{right:10px}.swipe .go[aria-disabled=true]{color:var(--slate);cursor:default}.swipe .go[aria-disabled=true]:not(:focus-visible){opacity:0}.swipe .go:focus-visible{outline:3px solid var(--yel);outline-offset:0;box-shadow:0 0 0 5px var(--ink)}
.dots{display:flex;flex-wrap:wrap;gap:7px;justify-content:center;margin-top:14px}.dots i{width:8px;height:8px;border-radius:50%;background:var(--line2)}.aside .dots i{background:#fff;box-shadow:inset 0 0 0 1px var(--edge)}.dots .on,.aside .dots .on{background:var(--green);box-shadow:none}.swipe>.nth{margin-top:6px;font:var(--fs);text-align:center}
.do>li{display:grid;grid-template-columns:32px minmax(0,1fr);gap:14px;padding-bottom:28px}.do>li:last-child{padding-bottom:0}.do>li>b{width:32px;height:32px;border-radius:50%;background:#fff;color:var(--green);font:600 16px/32px var(--av);text-align:center}.do>li>div{padding-top:4px}.do>li>div>*+*{margin-top:10px}.do h3+.soft{margin-top:4px}
.alts li{display:flex;gap:14px;align-items:start;justify-content:space-between;padding:10px 0;border-top:1px solid var(--line)}.cut:has(details[open])>.panel{display:none}.cut>.more{margin-top:4px}

/* the step Final files */
.final>*+*{margin-top:14px}.final .big video{--tall:min(62vh,560px)}.ailabel{margin-top:32px;padding-top:24px;border-top:1px solid var(--line)}.ailabel p{color:var(--slate)}.bar .act>small{padding:0}

/* views, put away */
.unread{max-width:var(--read)}.unread .gone{margin-top:12px}main>p+.unread{margin-top:40px}

@media(max-width:1100px){.seen{grid-template-columns:minmax(0,1fr)}.seen .big,.seen.deck .big{width:auto}.seen .film,.swipe .film{margin-top:0}.swipe.filmed{display:block;max-width:480px}.swipe.filmed .film{display:none}.swipe.filmed .dots{display:flex}}
@media(max-width:760px){.bar .acts>.b:last-child{flex:1 1 auto;white-space:nowrap}.posts>section{padding-block:24px}.head.posts .n{display:none}.head.posts .seg{width:100%}.head.posts .seg button{flex:1;justify-content:center;padding-inline:8px}
.making{gap:16px}.making+*{margin-top:0}article.m{gap:14px 16px;padding:14px}article.m .pic>:not(.mark){width:104px;height:185px}article.m .pic.deck>:not(.mark){height:130px}.out .m.small,.m.small{grid-template-columns:auto minmax(0,1fr)}.m.small .pic{grid-row:1/4;align-self:start}.m.small>:not(.pic,.card){grid-column:2}.soon li>div a{padding-block:10px;flex-basis:100%}.soon .rows.ask>li{gap:0}.soon .act .b{margin-left:-10px}.soon small,.soon .tag{margin-top:-8px}
.track7 li>:is(a,.at){display:none}.along>.soft{display:block;font:var(--fs);margin-top:6px}.seen .big{justify-content:center}.seen .big video,.seen .big img{--tall:min(56vh,460px)}.seen .film{max-width:none}.todo button{min-width:44px;min-height:44px;margin:-10px 0}.does .b:not(.text){width:100%}.work>.swipe{margin-inline:auto}}
`;
