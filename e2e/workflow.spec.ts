import { test, expect, Page } from "@playwright/test";
import sharp from "sharp";
test("service business workflow", async ({ browser }) => {
  const owner = await browser.newPage(),
    staff = await browser.newPage(),
    other = await browser.newPage();
  const request = async (p: Page, body: Record<string, unknown>) => {
    const token = await p.evaluate(
      () => JSON.parse(localStorage.getItem("sb-127-auth-token")!).access_token,
    );
    return p.request.post("/api", {
      headers: { authorization: "Bearer " + token },
      multipart: { body: JSON.stringify(body) },
    });
  };
  const click = (p: Page, name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  const fill = (p: Page, label: string, v: string) =>
    p.getByLabel(label, { exact: true }).first().fill(v);
  const signup = async (p: Page, email: string, path = "/") => {
    p.on("pageerror", (e) => console.log(e.message));
    p.on("response", async (r) => {
      if (r.url().endsWith("/api") && !r.ok()) console.log(await r.text());
    });
    await p.goto(path);
    await click(p, "Sign up");
    await fill(p, "Email", email);
    await fill(p, "Password", "fictional-2026");
    await click(p, "Sign up");
    await expect(
      p.getByText("Create company", { exact: true }).first(),
    ).toBeAttached();
  };
  async function create(p: Page, name: string) {
    await fill(p, "Business name", name);
    await click(p, "Create workspace");
    await expect(p.getByRole("heading", { name: "Overview" })).toBeVisible();
  }
  await signup(owner, "owner@example.test");
  await create(owner, "Demo A");
  await click(owner, "Team");
  await fill(owner, "Finance Staff email", "staff@example.test");
  await click(owner, "Create invitation link");
  await signup(
    staff,
    "staff@example.test",
    await owner.getByLabel("Invitation link").inputValue(),
  );
  await click(staff, "Accept invitation");
  await click(staff, "Customers & invoices");
  const company = await staff.locator("aside select").inputValue();
  for (const action of ["settings", "invite", "export", "remove"])
    expect((await request(staff, { company, action })).status()).toBe(400);
  await staff.getByText("+ New customer").click();
  await fill(staff, "Customer name", "Demo Studio");
  await click(staff, "Save customer");
  await staff.getByText("+ New invoice").click();
  await staff.getByLabel("Bill to").selectOption({ label: "Demo Studio" });
  await fill(staff, "Invoice number", "X1");
  await fill(staff, "Service description", "Design");
  await fill(staff, "Line item", "Logo");
  await fill(staff, "Unit price", "100");
  await click(staff, "Save draft");
  await staff.getByLabel("Service delivered").check();
  await click(staff, "Finalize");
  await staff.getByText("Record payment").click();
  await fill(staff, "Payment amount", "40");
  await click(staff, "Save payment");
  await expect(staff.getByText(/Outstanding 60.00/)).toBeVisible();
  await click(staff, "Expenses");
  await staff.getByText("+ New expense").click();
  await fill(staff, "Description", "Paper");
  await fill(staff, "Amount", "10");
  await click(staff, "Save expense");
  await expect(staff.getByText("Paper · Other")).toBeVisible();
  for (const p of [staff, owner]) {
    await p.reload();
    await expect(p.locator("#metrics")).toContainText("90.00");
    await expect(p.locator("#balances")).toContainText("60.00");
  }
  await click(staff, "Expenses");
  await staff.locator("input[type=file]").setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 80, height: 80, channels: 3, background: "white" },
    })
      .png()
      .toBuffer(),
  });
  await click(staff, "Upload privately");
  await click(staff, "Scan with OpenAI");
  await expect(staff.locator(".split").getByLabel("Description")).toHaveValue(
    "Draft bill",
  );
  const review = staff.locator(".split");
  await review.getByLabel("Description").fill("Corrected bill");
  await review.getByLabel("Amount").fill("7");
  const before = await (
    await request(staff, { company, action: "load" })
  ).json();
  expect(before.data.expenses).toHaveLength(1);
  const attachment = before.data.scans[0].id;
  const expense = {
    action: "expense",
    company,
    attachment,
    id: crypto.randomUUID(),
    supplier: "Demo",
    day: before.now,
    description: "Bill",
    category: "Other",
    currency: "LKR",
    amount: "7",
    notes: "",
    document: "",
  };
  expect((await request(staff, expense)).status()).toBe(400);
  await review.getByLabel(/I checked the source/).check();
  await review.getByText("Save expense").click();
  await expect(staff.getByText("Corrected bill · Other")).toBeVisible();
  expect(
    (await request(staff, { ...expense, confirm: true })).ok(),
  ).toBeTruthy();
  await owner.reload();
  await click(owner, "Explain my month");
  await expect(owner.locator(".insight")).toContainText("83.00");
  await click(owner, "Settings");
  const download = owner.waitForEvent("download");
  await click(owner, "Export invoices CSV");
  expect((await download).suggestedFilename()).toContain("invoices");
  await signup(other, "other@example.test");
  await create(other, "Demo B");
  for (const action of ["load", "view", "archive"])
    expect(
      (await request(other, { company, action, id: attachment })).status(),
    ).toBe(400);
  await click(owner, "Team");
  await click(owner, "Remove");
  await expect(owner.getByRole("button", { name: "Remove" })).toHaveCount(0);
  expect((await request(staff, { company, action: "load" })).status()).toBe(
    400,
  );
  await expect(other.locator("#metrics")).not.toContainText("83.00");
});
