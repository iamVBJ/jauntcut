// What is built and put away for now. Nothing of it is deleted: the data, the commands and the ranking of ideas go on as before.
//   views   how a post did: the page Results (/results), the numbers to fill in where a post was noted as posted, the lines that
//           ask for them, and the ranking of the kinds of ideas that is shown there. To bring it back, set it to true: the page is in the
//           menu again, and all of it asks and shows as before. The tests try both ways, and one in
//           look_test.ts says which it is now.
// What it changes takes it as a parameter with this as its default, so that a test can ask for either.
export const LATER: { readonly views: boolean } = { views: false };
