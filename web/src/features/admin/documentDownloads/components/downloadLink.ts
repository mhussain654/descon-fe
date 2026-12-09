/** Starts the browser download of a short-lived ZIP link (served as an attachment, so the page stays). */
export function openDownloadLink(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
