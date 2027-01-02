// How every page looks: the colours, the sizes of type, the top bar, the steps, and the pieces that wizard/ui.ts writes. What only one
// group of pages has is in the css- file of that group. css.ts joins them, this one first.
//   Colours    dark --shell and --raised for the bars; white --page to work on; one pale --pane beside it, and --well on that pane.
//              What can be pressed is the dark of the bars (--act) or its blue (--link), and the quieter button is that blue on --soft.
//              Green is only what is done, saved or good (--done, --green, --greent): never a button. Yellow is where you are, or what
//              waits for you (--yel, --yelt). Red (--red) is lost or wrong. There is no grey ground anywhere.
//   Type       --f1 31, --f2 25, --f3 20, --fb 16, --fs 13, each 1.25 times the one before. Nothing between, and nothing smaller.
//   Space      steps of 4. --gap is the edge of the window: 32, 40 where it is wide, 16 on a phone.
//   Links      blue, by colour and weight alone: never a line below, not even under the pointer.
//   Shadows    only under what lies over the page: a menu, a question.
//   Widths     760 and less is a phone, 1100 and less is narrow, 1440 is as wide as a page gets. Grounds reach the edge all the same.
const ARROW = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2351636F' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5.5 9 6.5 6.5L18.5 9'/%3E%3C/svg%3E")`;
const TICK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%231D5870' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5.5 12.5 4.2 4.2L18.5 8'/%3E%3C/svg%3E")`;
// A ground that reaches the edge of the window from inside the page: right, left, or both.
const reach = (colour: string, sides: string) => `background:${colour};border:0 solid;border-image:conic-gradient(${colour} 0 0) fill 0/0/${sides}`;

export const CSS_BASE = `
:root{--shell:#1E2C37;--raised:#30434F;--ink:#16232C;--slate:#51636F;--page:#fff;--pane:#E3F0F4;--well:#CFE2E9;--act:#1E2C37;--act2:#35495A;--link:#1D5870;--link2:#123F52;--soft:#DCE9EF;--soft2:#C9DCE5;--green:#0F6B4C;--greent:#DCEEE6;--done:#1F7D5B;--thumb:#9DB6C2;scrollbar-color:var(--thumb) transparent;scrollbar-width:thin;--yel:#FFCF4A;--yelt:#FFF0C2;--red:#A5382A;--redt:#F8E6E2;--quiet:#B4C3CD;--line:#D5E2E7;--line2:#BFD5DD;--edge:#758792;--hover:#F1F8FA;
--av:"Avenir Next",system-ui,sans-serif;--f1:600 31px/38px var(--av);--f2:600 25px/32px var(--av);--f3:600 20px/26px var(--av);--fb:400 16px/24px var(--av);--fs:400 13px/18px var(--av);--fm:500 16px/24px var(--av);--fsm:500 13px/18px var(--av);--gap:32px;--r:8px;--read:720px;color-scheme:light}
*{box-sizing:border-box;margin:0;padding:0}
html{background:var(--page);-webkit-text-size-adjust:100%;scroll-padding-top:76px}html:has(.bar){scroll-padding-bottom:84px}
body{font:var(--fb);color:var(--ink);min-height:100vh;display:flex;flex-direction:column;overflow-x:clip;overflow-wrap:anywhere;font-variant-numeric:lining-nums;-webkit-font-smoothing:antialiased}
h1{font:var(--f1);letter-spacing:-.01em;text-wrap:balance}h2{font:var(--f3)}h3{font:600 16px/24px var(--av)}.s{font:var(--f2);letter-spacing:-.005em}small{font:var(--fs)}
b{font-weight:600}img,video{display:block;max-width:100%}ul,ol{list-style:none}button,input,select,textarea{font:inherit;color:inherit}button{background:none;border:0;cursor:pointer}
a{color:var(--link);font-weight:500;text-decoration:none}a:hover{color:var(--link2)}
.i{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}.i.s{width:18px;height:18px}
:focus-visible{outline:3px solid var(--yel);outline-offset:1px;box-shadow:0 0 0 1px var(--ink)}
[hidden]{display:none!important}
/* a pane that scrolls beside the page: its scrollbar is there while the pointer or the keys are in it, never next to the page’s own */
:is(.rs-side-in,.insp,[data-ideas] .aside>*){scrollbar-width:thin;scrollbar-color:transparent transparent}:is(.rs-side-in,.insp,[data-ideas] .aside>*):is(:hover,:focus-within){scrollbar-color:var(--thumb) transparent}
.hid{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.soft,.lead{color:var(--slate)}.lead{max-width:72ch}.fix{color:var(--red);font-weight:500}
code{font:500 14px ui-monospace,monospace}

/* the top bar, and the same five pages at the foot of a phone */
header{background:var(--shell);color:#fff;position:sticky;top:0;z-index:20;height:60px;flex:none;display:flex;align-items:center;gap:28px;padding:0 max(var(--gap),calc((100vw - 1440px)/2 + var(--gap)))}
.brand{min-height:44px;display:flex;align-items:center;gap:10px;font:var(--f3);color:#fff}.brand:hover{color:#fff}.brand b{font-weight:600}
@media(prefers-reduced-motion:no-preference){.brand svg path{transition:transform .6s cubic-bezier(.2,.8,.2,1)}.brand:hover svg path,.brand:focus-visible svg path{transform:translateX(-6px)}}
header nav{display:flex;gap:4px;flex:1}header nav a{display:flex;align-items:center;gap:8px;height:40px;padding:0 14px;border-radius:var(--r);color:var(--quiet);font:var(--fm)}
header nav a:hover{color:#fff}header nav [aria-current]{background:var(--raised);color:#fff}header nav [aria-current] .i{color:var(--yel)}
header .create{background:var(--raised);color:#fff}header .create:hover{background:#3D5261;color:#fff}.tabbar{display:none}

/* the steps: a band with the name of the post, and a yellow line where you are */
.band{background:var(--shell);color:#fff;padding:4px max(var(--gap),calc((100vw - 1440px)/2 + var(--gap))) 0;border-top:1px solid var(--raised);display:grid;grid-template-columns:auto minmax(0,1fr);gap:28px;align-items:center}
.band .of{max-width:264px;min-width:0}.of a{display:flex;align-items:center;gap:10px;min-height:44px;font:var(--fm);line-height:20px;color:#fff}.of a span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.of a .i{color:var(--quiet)}.of a:hover .i{color:#fff}.of .count{display:none}
.way{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:2px;height:52px;margin-top:8px}
.way li{position:relative}.way li>:is(a,.at){display:flex;align-items:center;justify-content:center;gap:8px;height:44px;background:var(--raised);color:var(--quiet);font:var(--fm);white-space:nowrap}
.way li:first-child>:is(a,.at){border-radius:6px 0 0 6px}.way li:last-child>:is(a,.at){border-radius:0 6px 6px 0}.way a:hover{color:#fff;background:#3D5261}
.way .done>:is(a,.at){background:var(--done);color:#fff}.way .done>a:hover{background:#25926B}
.way [aria-current]>:is(a,.at){background:var(--page);color:var(--ink);height:52px;border-radius:6px 6px 0 0!important;padding-bottom:8px}
.playhead{position:absolute;left:-8px;top:-9px;width:14px;height:61px;z-index:2}

/* the page */
main{flex:1;width:100%;max-width:1440px;margin:0 auto;padding:28px var(--gap) 56px}
main>section+section{margin-top:40px}section>h1+*{margin-top:16px}section>h2.s+*{margin-top:16px}
main p:not(.when,.foot p),main .job,.note{max-width:var(--read)}
.head,.top{display:flex;align-items:center;gap:12px 16px;flex-wrap:wrap;margin-bottom:20px}.head h1,.top>:first-child{margin-right:auto}.head .lead{flex:0 0 100%;max-width:none;padding-right:max(0px,100% - var(--read));margin-top:-8px}.head .n{font:var(--f3);color:var(--slate)}
.top+.hid+*{margin-top:0}h1+.lead,h1+.soft,h1+.step>.lead:first-child{margin-top:4px}h1:has(+.step){margin-bottom:4px}.side+.side{margin-top:28px}:is(.seg,.tabs)>:is(span,li,p){align-self:center;padding:5px 14px;color:var(--slate)}.top+.lead,.head+.lead{margin-top:-12px}
.tint{${reach("var(--pane)", "0 100vw")};--line:var(--line2);padding-block:28px}
main:has(>.split,>.sided,>.step>.split,>.step>.sided),.step:has(>.split,>.sided){padding-block:0;display:flex;flex-direction:column}.step:has(>.split,>.sided){flex:1}
:is(main,.step):has(>.split)>:not(.split,.bar,.step,h1.hid){margin-top:24px}:is(main,.step):has(>.bar){padding-bottom:0}
.split{flex:1;display:grid;grid-template-columns:minmax(0,1fr) minmax(400px,480px);margin:0 calc(-1*var(--gap))}
.work{padding:28px 32px 48px var(--gap);min-width:0}.aside{${reach("var(--pane)", "0 100vw 0 0")};padding:28px var(--gap) 40px 32px;min-width:0;--line:var(--line2)}
:where(.work,.aside,.pane)>:where(*+*){margin-top:12px}:where(.work,.aside,.pane)>:where(*+h2){margin-top:28px}:where(.work,.aside,.pane)>:where(h2+*,.note+.note){margin-top:8px}:where(.work,.aside,.pane)>:where(.head+*){margin-top:0}:where(h3+.facts){margin-top:4px}:where(.empty+*){margin-top:24px}
.bar{position:sticky;bottom:0;z-index:12;border-image:linear-gradient(var(--line) 1px,var(--page) 1px) fill 0/0/0 100vw;margin:0 calc(-1*var(--gap));padding:12px var(--gap);display:flex;align-items:center;gap:12px}
.bar.lone .acts{margin-left:auto}.bar .st{margin-right:auto;font-weight:500;display:flex;gap:10px;align-items:center}
.empty{padding:40px 32px;background:var(--pane);border-radius:12px;text-align:center}.empty p{margin:6px auto 16px}.empty .acts{justify-content:center}.empty>:last-child{margin-bottom:0}

/* the dark menu at the left, and what it opens */
.sided{flex:1;display:grid;grid-template-columns:272px minmax(0,1fr);margin:0 calc(-1*var(--gap))}
.smenu{${reach("var(--shell)", "0 0 0 100vw")};color:#fff;padding:20px 12px 32px;box-shadow:0 -1px var(--raised)}.smenu h1{padding:0 12px 14px calc(var(--gap) - 12px)}.smenu h2{font:var(--fsm);color:var(--quiet);padding:18px 12px 6px calc(var(--gap) - 12px)}
.smenu :is(a,button){display:flex;align-items:center;gap:12px;width:100%;min-height:44px;padding:8px 12px 8px calc(var(--gap) - 12px);border-radius:var(--r);color:var(--quiet);font:var(--fb);text-align:left;margin-bottom:2px}.smenu :is(a,button):hover{color:#fff}
.smenu :is([aria-current],[aria-pressed=true]){background:var(--raised);color:#fff;font-weight:500}.smenu :is([aria-current],[aria-pressed=true]) .i{color:var(--yel)}.smenu small{margin-left:auto;color:inherit;white-space:nowrap}
.pane{padding:28px var(--gap) 56px 48px;min-width:0}

/* buttons */
.b{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:8px 16px;border-radius:var(--r);font:var(--fm);background:var(--act);color:#fff;text-align:center}.b:hover{background:var(--act2);color:#fff}
.b.q{background:var(--soft);color:var(--link)}.b.q:hover{background:var(--soft2);color:var(--link2)}
.b.text,.b.text:hover{background:none;padding-inline:10px}.b.text:hover{background:var(--soft)}
.b.plain{background:none;color:var(--ink);font:var(--fb);padding-inline:10px}.pop .b.plain{justify-content:flex-start;width:100%}.b.plain:hover{background:var(--pane);color:var(--ink)}
.b.q[data-bad]{background:var(--redt);color:var(--red)}.b.q[data-bad]:hover{background:#F2D5CE;color:#842511}.b.bad{background:var(--red);color:#fff}.b.bad:hover{background:#842511}.b.plain[data-bad]{background:none}.b.plain[data-bad]:hover{background:var(--redt)}
:is(.aside,.tint,.note,.empty,.panel,main .job,.direction.chosen) .b.q:not(.text,.plain,[data-bad]){background:#fff}:is(.aside,.tint,.note,.empty,.panel,main .job,.direction.chosen) .b.q:not(.text,.plain,[data-bad],[disabled]):hover{background:var(--soft)}
:is(.aside,.tint) .b.text:hover{background:var(--well)}
.b[disabled],.b.q[disabled],.b.q[disabled]:hover{background:var(--pane)!important;color:var(--slate);cursor:default}:is(.aside,.tint,.panel,main .job) .b[disabled]{background:var(--well)!important}
.b[aria-disabled]{opacity:.75;cursor:progress}.b[aria-disabled]::after{content:"…"}.b[data-still]:focus-visible{outline:none;box-shadow:none}
.act{display:inline-flex;flex-wrap:wrap;gap:6px 12px;align-items:center;max-width:100%}.act small{color:var(--slate);max-width:var(--read)}.act:has(>small){display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.acts>.act{display:contents}.acts>.act>small,.acts>.why{order:1;flex-basis:100%;max-width:none;padding-right:max(0px,100% - var(--read))}
.why{color:var(--red);font-weight:500;margin-top:8px;flex-basis:100%}
.next{position:relative;z-index:1;display:inline-block;padding:4px 0}.note .next{display:inline}.next::after{content:" →" / ""}

/* the menu behind three dots */
.menu{position:relative;flex:none}.menu>summary{width:40px;height:40px;padding:0;margin:0!important;border-radius:var(--r);display:grid;place-items:center;color:var(--slate)}.menu>summary::before{display:none}.menu>summary:hover,.menu[open]>summary{background:var(--pane);color:var(--ink)}:is(.aside,.tint) .menu>summary:hover,:is(.aside,.tint) .menu[open]>summary{background:var(--well)}
.pop{position:absolute;right:0;top:44px;z-index:15;background:#fff;color:var(--ink);border-radius:var(--r);padding:6px;width:max-content;min-width:220px;max-width:min(320px,calc(100vw - 32px));box-shadow:0 0 0 1px var(--line),0 12px 32px #16232c2e}.menu.left>.pop{right:auto;left:0}
.pop .act{display:flex;flex-direction:column;align-items:stretch;gap:0}.pop .why{padding:0 10px 8px;margin:0}.pop .act small{padding:0 10px 8px}

/* one of several: words side by side on a pale ground, the chosen one white */
.seg,.tabs{display:inline-flex;flex-wrap:wrap;background:var(--pane);border-radius:var(--r);padding:3px;gap:2px;max-width:100%}.tabs{margin:16px 0}
:is(.seg,.tabs)>:is(a,button,label){display:flex;align-items:center;gap:8px;min-height:34px;padding:5px 14px;border-radius:6px;font:var(--fm);color:var(--slate);white-space:nowrap;cursor:pointer}:is(.seg,.tabs)>:is(a,button,label):hover{color:var(--ink)}
:is(.seg,.tabs)>:is([aria-current],[aria-pressed=true],:has(:checked)){background:#fff;color:var(--ink)}:is(.seg,.tabs)>:is([aria-current],[aria-pressed=true],:has(:checked)) .i{color:var(--link)}.seg .n{font:var(--fsm);color:var(--slate)}
.seg label:has(:focus-visible){outline:3px solid var(--yel);box-shadow:0 0 0 1px var(--ink)}:is(.aside,.tint) :is(.seg,.tabs){background:var(--well)}

/* what is filled in */
.field{display:block;max-width:640px}.field>span,legend{display:block;font:var(--fm);margin-bottom:6px}fieldset{border:0;min-width:0}
input:not([type=radio],[type=checkbox],[type=file]),textarea,select{width:100%;min-height:40px;padding:7px 12px;border:1px solid var(--edge);border-radius:var(--r);background-color:#fff}textarea{display:block;resize:vertical;min-height:72px}::placeholder{color:var(--slate);opacity:1}
select{appearance:none;padding-right:36px;background:#fff ${ARROW} right 10px center/18px no-repeat}input[type=date]{width:190px}input[type=date]::-webkit-calendar-picker-indicator{opacity:.65;cursor:pointer;padding:4px;margin-right:-4px}
.find{max-width:none;position:relative}.find input{min-height:48px;padding-left:44px;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2351636F' stroke-width='1.75' stroke-linecap='round'%3E%3Ccircle cx='10.5' cy='10.5' r='6.5'/%3E%3Cpath d='m15.3 15.3 5.2 5.2'/%3E%3C/svg%3E") 14px center/20px no-repeat}
input:is([type=radio],[type=checkbox]):not(.hid,.sw){appearance:none;width:20px;height:20px;flex:none;margin:2px 0;border:1px solid var(--edge);border-radius:5px;background:#fff;cursor:pointer}input[type=radio]:not(.hid){border-radius:50%!important}
input[type=checkbox]:not(.sw):checked{border-color:transparent;background:var(--soft) ${TICK} center/18px no-repeat}input[type=radio]:not(.hid):checked{border:6px solid var(--link)}
.choose{display:flex;flex-wrap:wrap;gap:8px}.choose legend{float:left;width:100%;margin:0}.choose label{display:flex;gap:10px;padding:9px 16px 9px 12px;border-radius:var(--r);box-shadow:inset 0 0 0 1px var(--line2);background:#fff;cursor:pointer;min-width:0;max-width:340px}.choose label>.i{margin-top:2px;color:var(--slate)}
.choose b{display:block;font-weight:500}.choose small{display:block;color:var(--slate);margin-top:2px}.choose label:not(.off,:has(:checked)):hover{box-shadow:inset 0 0 0 1px var(--edge)}.choose label:has(:checked){background:var(--soft);box-shadow:inset 0 0 0 1px var(--link)}.choose label:has(:focus-visible){outline:3px solid var(--yel);outline-offset:1px}.choose label :focus-visible{outline:none;box-shadow:none}
.choose .off{background:none;color:var(--slate);cursor:default}.choose .off input{background:var(--pane);cursor:default}
.choose:not(.ticks):has(small){display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));max-width:1064px}.choose:has(small) legend{grid-column:1/-1}.choose:has(small) label{max-width:none}
.ticks{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:0 16px;max-width:1064px}.ticks legend{grid-column:1/-1;margin-bottom:4px}.ticks label,.ticks label:not(.off,:has(:checked)):hover,.ticks label:has(:checked){background:none;box-shadow:none;padding:6px 0;max-width:none;min-height:36px}.ticks label:hover b{color:var(--link)}.ticks .off:hover b{color:inherit}
.choose:has([value=other]:not(:checked))+.field,.choose:has([value=own]:not(:checked))+.field{display:none}
.switch{display:block}.toggle{display:flex;gap:16px;align-items:center;justify-content:space-between;min-height:44px;cursor:pointer}.toggle b{display:block;font-weight:500}.toggle small{display:block}.switch .saved{color:var(--green);font:var(--fsm)}
.sw{appearance:none;width:40px;height:24px;border-radius:12px;background:var(--edge);position:relative;cursor:pointer;flex:none;transition:background .15s}.sw::after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:9px;background:#fff;transition:transform .15s}.sw:checked{background:var(--act)}.sw:checked::after{transform:translateX(16px)}
.pair{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 12px;align-items:end}.pair .field{max-width:none}.pair>*+*{margin-top:0!important}.pair .why{grid-column:1/-1;margin:0}.pair>.act:has(>small){display:contents}.pair>.act>small{grid-column:1/-1}.pair.even{grid-template-columns:1fr 1fr;max-width:420px}
[data-group]>*+*,[data-panel]>*+*{margin-top:16px}[data-panel]>h3{margin-top:24px}[data-panel]>h3+*{margin-top:8px}[data-panel]>:not(h2,.more)+.more:has(+h3){margin-top:24px}[data-panel]>.two>div>*+*{margin-top:12px}.more>*+.field{margin-top:12px}

/* something to open */
summary{display:flex;align-items:center;gap:8px;width:fit-content;min-height:40px;list-style:none;font:var(--fm);color:var(--link);cursor:pointer}summary::-webkit-details-marker{display:none}summary:hover{color:var(--link2)}
summary::before{content:"";flex:none;width:8px;height:8px;margin:0 4px 0 2px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg);transition:transform .15s}details[open]>summary::before{transform:translateY(-2px) rotate(45deg)}details.more[open]>summary{margin-bottom:8px}

/* small things */
ul.facts{display:flex;flex-wrap:wrap;gap:4px 18px;color:var(--slate);font:var(--fs)}ul.facts li{display:inline-flex;align-items:center;gap:7px}
dl.facts{max-width:var(--read)}dl.facts dt{font-weight:600}dl.facts dd{margin:2px 0 12px}dl.facts ol{list-style:decimal;padding-left:20px}
.tag{display:inline-flex;vertical-align:middle;align-items:center;gap:6px;font:var(--fsm);padding:3px 9px;border-radius:4px;background:var(--t);color:var(--d);white-space:nowrap}.tag .i{width:16px;height:16px}
.tag.green{--t:var(--greent);--d:var(--green)}.tag.yellow{--t:var(--yelt);--d:var(--ink)}.tag.red{--t:var(--redt);--d:var(--red)}.tag.grey{--t:#D8DEE2;--d:#44545F}
.tag.story{--t:#B9D2E8;--d:#2C5A85}.tag.tip{--t:#F1CFD8;--d:#8C3655}.tag.seasonal{--t:#F6D8B2;--d:#86490F}.tag.offbeat{--t:#DCD1EC;--d:#5F4590}.tag.trip{--t:#BFE1E4;--d:#1A5F69}.tag.whatif{--t:#E6D6C8;--d:#6E4B31}.tag.space{--t:#C9CEF0;--d:#3D4696}.tag.how{--t:#D3DAC0;--d:#4B5A22}.tag.fact{--t:#D8DEE2;--d:#44545F}.tag.farming{--t:#CFE5BE;--d:#386321}.tag.defence{--t:#D9D3C1;--d:#5A5135}.tag.news{--t:#F3CDBF;--d:#8D3D22}
.note{padding:10px 14px;border-radius:var(--r);background:var(--pane)}.note.warn{background:var(--yelt)}.note.wrong{background:var(--redt)}.note li{padding:6px 0 0}.note li:not(:last-child){padding-bottom:6px;border-bottom:1px solid #16232c1a}.note>p+:is(.act,.acts){margin-top:12px}.aside .note.plain{background:var(--well)}
.panel{background:var(--pane);border-radius:var(--r);padding:16px 18px;white-space:pre-wrap}.aside .panel{background:#fff}
.rows>*{padding:14px 0;border-bottom:1px solid var(--line)}.rows>:first-child{padding-top:4px}.rows>:last-child{border-bottom:0}.rows>li:not(.idea-row)>.acts{margin-top:10px}.side .rows+.more{margin-top:0}
.ask>li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 32px;align-items:center}.rows.ask>li>.acts{margin-top:0}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:12px 24px 12px 0;border-bottom:1px solid var(--line);vertical-align:top}th{font:var(--fsm);color:var(--slate)}
audio{width:100%;max-width:440px;height:44px;border-radius:var(--r);box-shadow:inset 0 0 0 1px var(--line2)}audio::-webkit-media-controls-enclosure{border-radius:var(--r);background:#fff}

/* a job: on its page, and in a bar on the others */
main .job{background:var(--pane);border-radius:var(--r);padding:16px 18px}.aside .job{background:#fff}main .job>*+*{margin-top:8px}.said:empty,.last:empty,.job .acts:empty{display:none}.said li{font:var(--fs);color:var(--slate);padding:2px 0}
.job[data-state=going] .last::before{content:"";display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--yel);box-shadow:inset 0 0 0 1px var(--ink);margin-right:9px;animation:beat 1.6s ease-in-out infinite}@keyframes beat{50%{opacity:.25}}
.job details p{font:var(--fs);color:var(--slate);white-space:pre-wrap}
.now>summary{display:flex;align-items:center;gap:8px;height:40px;min-height:40px;padding:0 14px;margin:0;border-radius:var(--r);color:#fff;font:var(--fm);white-space:nowrap}.now>summary::before{display:none}.now>summary:hover,.now[open]>summary{background:var(--raised);color:#fff}.beat{width:10px;height:10px;border-radius:50%;background:var(--yel);opacity:.45}.on .beat{opacity:1;animation:beat 1.6s ease-in-out infinite}
.now>ul{position:absolute;top:calc(100% + 8px);right:max(var(--gap),calc((100vw - 1440px)/2 + var(--gap)));width:min(400px,calc(100vw - 2*var(--gap)));max-height:calc(100dvh - 84px);overflow-y:auto;background:#fff;color:var(--ink);border-radius:var(--r);padding:4px 20px;box-shadow:0 0 0 1px var(--line),0 12px 32px #16232c2e}
.now li{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:2px 12px;align-items:center;padding:14px 0}.now li+li{border-top:1px solid var(--line)}.now .job{display:contents}.now .said{display:none}.now .what{grid-area:1/1}.now .t{grid-area:1/2;font:var(--fs);color:var(--slate);font-variant-numeric:tabular-nums}.now .acts{grid-area:1/3;margin:0}.now .last{grid-column:1/-1;font:var(--fs);color:var(--slate)}.now li>a{grid-column:1/-1;font:var(--fsm);justify-self:start}.now :is(details,.why) {grid-column:1/-1}

/* a list of which one is chosen, and beside it what belongs to it */
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,440px);gap:32px 48px;align-items:start}.two>[data-panels]{position:sticky;top:76px}.two .big{--tall:min(56vh,560px)}
.picks{display:block}.picks button{display:block;width:calc(100% + 24px);margin:0 -12px;text-align:left;padding:10px 12px;border-radius:var(--r);position:relative}.picks button+button::before{content:"";position:absolute;left:12px;right:12px;top:0;border-top:1px solid var(--line)}
.picks button:hover{background:var(--hover)}.picks .has{color:var(--red)}.picks [aria-pressed=true]{background:var(--pane)}.picks [aria-pressed=true]::before,.picks [aria-pressed=true]+button::before{opacity:0}.back-up{display:none}[data-panel]{scroll-margin-top:16px}[data-panel] h2:focus-visible{outline:none;box-shadow:none}
.swap{text-align:left;padding:3px;border-radius:var(--r)}.swap[aria-pressed=true]{box-shadow:0 0 0 3px var(--link)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:20px}

/* one large picture or video, and small ones in a row to choose from */
.big{--tall:min(68vh,640px);display:flex;justify-content:center}.big img{max-height:var(--tall);width:auto;height:auto;border-radius:6px}.big video{width:min(100%,calc(var(--tall)*.5625));aspect-ratio:9/16;background:var(--shell);border-radius:6px}.words{background:var(--shell);color:#fff;border-radius:4px;padding:12px 10px;font:var(--fsm);overflow:hidden}.big .words{width:360px;height:var(--tall);font:var(--f2);padding:40px 30px}
.film{display:grid;grid-template-columns:repeat(auto-fit,58px);gap:4px;justify-content:center;margin-top:16px}.film button{min-height:32px;border-radius:6px;font:var(--fsm);padding:3px;color:var(--slate);text-align:center}.film img,.film .play{width:52px;margin-bottom:3px;border-radius:3px}.film .play{display:grid;place-items:center;height:92px;background:var(--shell);color:#fff;font-size:26px}.film .play::before{content:"";border:solid transparent;border-width:.32em 0 .32em .5em;border-left-color:currentColor;margin-left:3px}
.film button:hover{background:var(--pane)}.film .has{color:var(--red);font-weight:600}.film .has::after{content:" !"}.film [aria-pressed=true]{box-shadow:0 0 0 3px var(--link);color:var(--ink)}.film .has[aria-pressed=true]{color:var(--red)}

/* over the page: a question, and one line at the foot */
dialog{margin:auto;max-width:min(480px,calc(100vw - 32px));padding:28px;border:0;border-radius:12px;color:var(--ink);background:#fff;font:inherit;box-shadow:0 12px 48px #16232c40}dialog::backdrop{background:#16232c99}dialog>p{font:var(--f3);margin-bottom:24px;white-space:pre-line}.asks-words{width:480px}.asks-words>p{margin-bottom:16px}.asks-words>.field+.field{margin-top:14px}.asks-words>.acts{margin-top:22px}#sure~.acts{flex-direction:row-reverse;justify-content:flex-start}.asks-words :is(input,textarea){width:100%;max-width:none}.asks-words :is(input,textarea):focus{outline:0;box-shadow:none;border-color:var(--link)}
body[data-learning] .foot{display:none}.foot{position:fixed;inset:auto 0 24px;display:flex;justify-content:center;pointer-events:none;z-index:40}body:has(.bar) .foot{bottom:84px}.foot p{display:flex;gap:20px;align-items:center;max-width:min(640px,calc(100vw - 32px));padding:10px 10px 10px 18px;border-radius:var(--r);background:var(--ink);color:#fff;pointer-events:auto}.foot :is(button,a){font:var(--fm);color:#fff;white-space:nowrap;min-height:40px;padding:8px 14px;border-radius:6px;background:var(--raised)}.foot :is(button,a):hover{background:#3D5261}

/* the parts of a step */
.step>*+*{margin-top:16px}.step>section,.step>h2{margin-top:40px}.step>section+.acts{margin-top:40px;padding-top:24px;border-top:1px solid var(--line)}.step>h1{margin-bottom:16px}.step>h1+*{margin-top:0}.step>h1+:is(.lead,.soft){margin-top:-12px}.step>:is(.split,.sided,.bar){margin-top:0}
.step :where(section:not(.direction))>*+*{margin-top:12px}.step :where(section:not(.direction))>h2+*{margin-top:8px}

@media(min-width:1400px){:root{--gap:40px}}
@media(max-width:1100px) and (min-width:761px){header{gap:14px}header nav a{padding:0 9px;white-space:nowrap}header nav a .i{display:none}header:has(.now) .brand b{display:none}header .create{white-space:nowrap}.band{gap:14px}.band .of{max-width:180px}.way li>:is(a,.at){padding:0 4px}.way .i{display:none}
.split{grid-template-columns:minmax(0,1fr) 372px}.work{padding-right:24px}.aside{padding-left:24px}.sided{grid-template-columns:230px minmax(0,1fr)}.pane{padding-left:28px}.two{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:32px}}
@media(max-width:760px){
:root{--gap:16px}html{scroll-padding:68px 0 72px}html:has(.bar){scroll-padding-bottom:180px}body{padding-bottom:64px}main{padding-block:20px 32px}
header{height:56px;justify-content:space-between}header nav{display:none}
.tabbar{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);position:fixed;inset:auto 0 0;height:64px;background:var(--shell);z-index:30;padding:4px}.tabbar a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font:var(--fsm);color:var(--quiet);border-radius:var(--r)}.tabbar [aria-current]{background:var(--raised);color:#fff}.tabbar [aria-current] .i{color:var(--yel)}
.band{grid-template-columns:minmax(0,1fr);gap:0;padding-top:0;padding-bottom:4px}.band .of{max-width:none}.of a span{-webkit-line-clamp:1}.of .count{display:flex;justify-content:space-between;font:var(--fsm);color:var(--quiet)}.count b{font-weight:500;color:#fff}
.way{height:44px;margin:-8px 0 -4px;gap:3px}.way li>:is(a,.at){height:44px!important;padding:18px 0!important;background-clip:content-box!important;font-size:0;gap:0;border-radius:0!important}.way .i,.playhead{display:none}.way [aria-current]>:is(a,.at){background-color:var(--yel)}
.b,.menu>summary,summary,input:not([type=radio],[type=checkbox],[type=file]),select{min-height:44px}.menu>summary{width:44px;height:44px}:is(.seg,.tabs)>:is(a,button,label){min-height:44px;padding:8px 12px}.ticks label,.ticks label:not(.off,:has(:checked)):hover,.ticks label:has(:checked){min-height:44px;padding:10px 0}.choose label{max-width:none;flex:1 1 100%;min-height:44px}
:is(.seg,.tabs):has(>:nth-child(4)){flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.head h1,.head .lead{flex-basis:100%}.head .lead{order:-1}.head h1{order:-2}.head>.acts{width:100%}.next{padding:10px 0}
.split{display:block}.work{padding:20px var(--gap) 24px}.aside{padding:24px var(--gap) 28px;border-image-outset:0}
.bar{bottom:64px;flex-wrap:wrap;padding-block:10px}.bar .st{flex-basis:100%}.bar .acts{width:100%;flex-wrap:nowrap}.bar .acts>:last-child{flex:1}.bar .b{width:100%}
.sided{display:block}.smenu{padding:12px 0 12px;border-image:none}.smenu h1{padding:0 var(--gap) 8px}.smenu h2{display:none}.smenu,.smenu ul{display:flex;overflow-x:auto;scrollbar-width:none;gap:4px}.smenu ul{overflow:visible;flex:none}.smenu ul:first-of-type,.smenu:has(h1) ul{padding-left:var(--gap)}.smenu:has(h1){flex-wrap:wrap}.smenu h1{flex-basis:100%}.smenu:has(h1) ul{overflow-x:auto;flex:0 1 auto;max-width:100%;padding-right:var(--gap)}.smenu :is(a,button){width:auto;white-space:nowrap;padding:8px 14px;margin:0;background:var(--raised)}.smenu :is([aria-current],[aria-pressed=true]){background:#fff;color:var(--ink)}.smenu :is([aria-current],[aria-pressed=true]) .i{color:var(--link)}.smenu small{margin-left:0}
.pane{padding:20px var(--gap) 24px}.empty{padding:28px 16px}
.two{grid-template-columns:minmax(0,1fr)}.two>[data-panels]{position:static}.back-up{display:inline-flex}.ask>li{grid-template-columns:minmax(0,1fr)}.pair:not(.even){grid-template-columns:minmax(0,1fr)}.pair:not(.even) .act{display:block}
.film{display:flex;flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start;padding:4px}.film button{flex:none}.film button:not(:has(img)){min-width:58px;min-height:44px}.big .words{font:var(--f3);padding:24px 20px;height:auto;min-height:160px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 12px}
header:has(.now){gap:8px}header:has(.now) .brand b{display:none}header .create{white-space:nowrap}.now{margin-left:auto}.now>summary{height:44px;padding:0 12px}.now>ul{max-height:calc(100dvh - 148px)}.now>summary span{position:absolute;clip-path:inset(50%)}.now li>a{display:flex;align-items:center;min-height:44px}.foot,body:has(.bar) .foot{bottom:76px}body:has(.bar) .foot{bottom:180px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
`;
