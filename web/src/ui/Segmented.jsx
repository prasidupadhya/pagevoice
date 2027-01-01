import { useId, useLayoutEffect, useRef } from "react";
import { slideMark } from "./motion";

/** One of a few choices. The mark slides to the one that is chosen. */
export default function Segmented({ label, options, value, onChange }) {
  const name = useId(),
    root = useRef(null),
    marked = useRef(null);
  useLayoutEffect(() => {
    const chosen =
      root.current.children[options.findIndex(({ id }) => id === value)];
    slideMark(marked.current, chosen, "::before");
    marked.current = chosen;
  }, [value]);
  return (
    <div className="segmented" role="radiogroup" aria-label={label} ref={root}>
      {options.map(({ id, text, ...rest }) => (
        <label key={id} {...rest}>
          <input
            type="radio"
            name={name}
            value={id}
            checked={value === id}
            onChange={() => onChange(id)}
          />
          <span>{text}</span>
        </label>
      ))}
    </div>
  );
}
