import { useEffect, useState } from "react";
import { pictureOf } from "../offline/pictures";

/** A picture of the book, read from its file when it comes near the page. */
export default function Picture({ book, path, alt = "", caption }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let active = true,
      made;
    pictureOf(book.sourceFile, path)
      .then((blob) => {
        if (active && blob) setUrl((made = URL.createObjectURL(blob)));
      })
      .catch((error) => console.warn("Picture not shown:", error.message));
    return () => {
      active = false;
      URL.revokeObjectURL(made);
    };
  }, [book.sourceFile, path]);
  if (!url) return null;
  return (
    <figure>
      <img src={url} alt={caption === alt ? "" : alt} />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
