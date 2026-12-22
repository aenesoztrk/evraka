export function googleFormPage(questions, title = "Staj Evrakı Teslim Formu") {
  const items = questions.map(([name, type, entry, required = false, options = null], index) => [index + 1, name, null, type, entry ? [[entry, options && options.map((option) => [option]), required ? 1 : 0]] : null]);
  const data = [null, [null, items, null, null, null, null, null, null, title], "/forms", title];
  return `<html><form><input type="hidden" name="fbzx" value="-123"><input type="hidden" name="partialResponse" value="[null,&quot;-123&quot;]"><input type="hidden" name="submissionTimestamp" value="-1"></form><script>var FB_PUBLIC_LOAD_DATA_ = ${JSON.stringify(data)};</script></html>`;
}

export function mockGoogle(page, submit = () => new Response('<div class="vHW8K">Yanıtınız kaydedildi.</div>', { status: 200 })) {
  const original = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), method: options.method || "GET", body: options.body });
    if (options.method === "POST") return submit();
    return typeof page === "function" ? page(String(url)) : new Response(page, { status: 200 });
  };
  return { requests, restore: () => { globalThis.fetch = original; } };
}
