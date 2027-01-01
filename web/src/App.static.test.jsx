import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IDBFactory } from "fake-indexeddb";
import { webcrypto } from "node:crypto";
import App from "./App";
const sample = {
  title: "A quiet book",
  author: "A reader",
  language: "en",
  format: "epub",
  chapters: [
    {
      title: "Chapter 1",
      source: "ch.xhtml",
      sentences: ["A quiet book begins."],
    },
  ],
  analysis: {
    sections: [
      {
        title: "Chapter 1",
        index: 0,
        kind: "chapter",
        confidence: "high",
        flags: [],
      },
    ],
    startChapter: 0,
    reviewCount: 0,
  },
  startChapter: 0,
  searchIndex: [],
  warnings: [],
  sourceSize: 50,
};
beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("caches", {
    open: async () => ({ match: async () => undefined }),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url) => {
      throw Error(`Unexpected fetch: ${url}`);
    }),
  );
  vi.stubGlobal(
    "Worker",
    class {
      postMessage(data) {
        if (data.file)
          queueMicrotask(() =>
            this.onmessage?.({
              data: { type: "complete", book: structuredClone(sample) },
            }),
          );
      }
      terminate() {}
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  HTMLMediaElement.prototype.pause = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
});
afterEach(() => vi.unstubAllGlobals());
it("starts without a backend, makes no API probe and never presents a connection banner", async () => {
  render(<App />);
  await screen.findByRole("heading", {
    name: "Add a book to start reading.",
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(
    screen.queryByText(/could not reach|PageVoice API|PocketBase/i),
  ).toBeNull();
});
it("has no downloads menu: voices and OCR are fetched only when needed", async () => {
  render(<App />);
  await screen.findByRole("heading", {
    name: "Add a book to start reading.",
  });
  expect(screen.queryByRole("button", { name: /Document tools/ })).toBeNull();
  expect(screen.queryByText(/Download/)).toBeNull();
});
it("session-only import disappears in a fresh app instance, with keyboard-accessible confirmation", async () => {
  const first = render(<App />);
  await screen.findByRole("heading", {
    name: "Add a book to start reading.",
  });
  await userEvent.click(
    screen.getByRole("button", { name: "Open a book without saving it" }),
  );
  fireEvent.change(screen.getByLabelText("Choose a file"), {
    target: { files: [new File(["book"], "book.epub")] },
  });
  await screen.findByRole("tab", { name: "Read", selected: true });
  await userEvent.click(
    screen.getByRole("button", { name: "Back to library" }),
  );
  await screen.findByText(/Session only/);
  expect(fetch).not.toHaveBeenCalled();
  first.unmount();
  render(<App />);
  await waitFor(() =>
    expect(
      screen.getByRole("heading", {
        name: "Add a book to start reading.",
      }),
    ).toBeTruthy(),
  );
});
it("opens a new book, and finds text inside the reader", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  render(<App />);
  await screen.findByRole("heading", {
    name: "Add a book to start reading.",
  });
  fireEvent.change(screen.getByLabelText("Choose a file"), {
    target: { files: [new File(["book"], "book.epub")] },
  });
  await screen.findByRole("tab", { name: "Read", selected: true });
  await userEvent.click(screen.getByRole("button", { name: "Find in book" }));
  await userEvent.type(
    screen.getByPlaceholderText("Find in this book"),
    "quiet",
  );
  await screen.findByText("1 of 1");
  await userEvent.click(
    screen.getByRole("button", { name: "Back to library" }),
  );
  await screen.findByRole("heading", { name: "Continue reading" });
});
it("adds a pasted text, renames the book, removes it and brings it back", async () => {
  render(<App />);
  await userEvent.click(
    await screen.findByRole("button", { name: "Paste text instead" }),
  );
  await userEvent.type(screen.getByLabelText("Text"), "It was blue.");
  await userEvent.click(screen.getByRole("button", { name: "Add text" }));
  await userEvent.click(
    await screen.findByRole("button", { name: "Back to library" }),
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Book details · A quiet book" }),
  );
  const title = screen.getByLabelText("Title");
  await userEvent.clear(title);
  await userEvent.type(title, "The sea");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await userEvent.click(
    await screen.findByRole("button", { name: "Book details · The sea" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Remove book" }));
  await screen.findByRole("heading", { name: "Add a book to start reading." });
  await userEvent.click(screen.getByRole("button", { name: "Undo" }));
  await screen.findByRole("heading", { name: "The sea" });
});
