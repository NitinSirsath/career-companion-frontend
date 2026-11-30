import { Fragment } from 'react';

/**
 * A value made of parts, such as "Priya Nair, priya@northwind.example" or "Dec 4, 3:00 PM IST":
 * a line breaks only between the parts, never inside one, and fits them on one line when there is
 * room (owner, 30 Nov 2026, mock `MAILVIEW-GAPS-mock/`). A part longer than the line still wraps.
 */
export function ValueParts({ parts }: { parts: readonly string[] }) {
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          <span className="inline-block max-w-full">
            {part}
            {index < parts.length - 1 && ','}
          </span>
        </Fragment>
      ))}
    </>
  );
}
