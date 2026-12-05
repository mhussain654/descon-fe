/** A sent message in a table cell: its title, when it has one, above the text. */
export function MessageText({ title, body }: { title?: string; body?: string }) {
  return (
    <div className="min-w-48 max-w-md whitespace-normal text-start">
      {title ? <p dir="auto" className="font-medium text-text-primary">{title}</p> : null}
      <p dir="auto" className="mt-0.5 text-sm text-text-secondary">{body}</p>
    </div>
  );
}
