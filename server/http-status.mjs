// HTTP status codes are the only numeric codes the response side accepts. Some
// errors carry a `status` of their own for a different protocol: a synchronous
// child process reports its exit code there (0 success, 1 failure), so a
// LibreOffice crash used to surface as `writeHead(1)` and take the whole server
// down instead of answering the request. Everything that reaches writeHead goes
// through these two helpers so a foreign code can only ever become 500.
export function validStatus(value, fallback = 500) {
  const code = Number(value);
  return Number.isInteger(code) && code >= 100 && code <= 599 ? code : fallback;
}

// For an error's own status: only a real client or server error code is kept,
// so the catch block can never hand writeHead something below 400.
export function clientErrorStatus(value, fallback = 500) {
  const code = Number(value);
  return Number.isInteger(code) && code >= 400 && code <= 599 ? code : fallback;
}
