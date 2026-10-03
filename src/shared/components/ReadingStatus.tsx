/** A visible, accessible read state; driven only by the existing loading flag. */
export function ReadingStatus() {
  return <div className="polish-loading" role="status"><i aria-hidden="true" /><span>正在读取资料…</span></div>;
}
