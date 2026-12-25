// Sends a finished post to your accounts at its time. The guide is docs/posting.md.
//   npm run post <slug>               shows exactly what would go out, and its code. Sends nothing
//   npm run post <slug> send <code>   sends the post with that code, and only that one
//   npm run post <slug> cancel        takes it back before its time
//   npm run posts                     what is waiting, what went out, what went wrong
import { channel, postingService, readAccounts } from "./account-file";
import { type Around, cancel, follow, look, type Row, send } from "./post-steps";
import { cancelVideo, uploadVideo, videoState } from "./youtube";

const show = (rows: Row[]) => rows.forEach((r) => console.log(`${r.at}  ${r.slug}  ${r.nick} (${r.name})  ${r.state}${r.link ? `  ${r.link}` : ""}${r.why ? `\n    ${r.why}` : ""}`));

(async () => {
  const [slug, what, code] = process.argv.slice(2);
  const o: Around = {
    root: ".", now: new Date(), accounts: readAccounts(),
    links: {
      instagram: postingService,
      youtube: (a) => {
        const tube = channel(a);
        return {
          works: () => tube.json("/channels?part=id&mine=true"), upload: (r, from, save) => uploadVideo(tube, r, from, save),
          state: (id, at) => videoState(tube, id, at), cancel: (id) => cancelVideo(tube, id),
        };
      },
    },
  };
  let wrong = 0;
  if (!slug) {
    const all = await follow(o);
    show(all.rows);
    wrong = all.wrong;
    console.log(`${all.rows.length} posts, ${wrong} with a problem`);
  } else if (!what) {
    const seen = await look(slug, o);
    for (const p of seen.problems) console.error(`FAIL  ${p}`);
    wrong = seen.problems.length;
    console.log(`${seen.page}\n${seen.code ? `once approved: npm run post ${slug} send ${seen.code}` : `${wrong} problems, so there is nothing to approve yet`}`);
  } else if (what === "send") {
    const rows = await send(slug, code, o);
    show(rows);
    wrong = rows.filter((r) => r.state !== "waiting" || r.why).length;
  } else if (what === "cancel") console.log((await cancel(slug, o)).join("\n"));
  else throw new Error("usage: npm run post <slug> [send <code> | cancel], or npm run posts");
  process.exit(wrong ? 1 : 0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
