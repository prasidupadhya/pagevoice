import { summarizer } from "./summary";
// Holds the open book, weighed once. A long one takes a phone a moment. A request
// is the scope as text, which comes back with the answer.
let summarize;
self.onmessage = ({ data }) => {
  if (data.book) summarize = summarizer(data.book);
  else self.postMessage({ key: data.key, ...summarize(JSON.parse(data.key)) });
};
