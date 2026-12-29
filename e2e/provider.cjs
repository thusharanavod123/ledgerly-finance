// Preloaded only by the isolated Playwright server.
const original = global.fetch;
global.fetch = async function (input, init) {
  if (String(input?.url ?? input) !== "https://api.openai.com/v1/responses")
    return original(input, init);
  const request = JSON.parse(
    typeof init?.body === "string" ? init.body : await input.clone().text(),
  );
  const result = request.text.format.schema.properties.reviews
    ? { reviews: ["review0"] }
    : {
        supplier: "Demo supplies",
        document: "S1",
        day: null,
        currency: "LKR",
        subtotal: null,
        tax: null,
        total: "7.00",
        category: "Other",
        description: "Draft bill",
        warnings: ["Check description"],
        missing: ["day"],
      };
  return Response.json({
    usage: { total_tokens: 19 },
    output: [
      { content: [{ type: "output_text", text: JSON.stringify(result) }] },
    ],
  });
};
