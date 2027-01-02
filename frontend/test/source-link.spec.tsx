// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { it, afterEach, expect, vi } from "vitest";
import { SourceLink } from "../src/features/vacancies/detail/source-link";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("keeps external navigation native and marks only primary or middle clicks", async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", send);
  const props = {
    id: "first",
    url: "https://example.org",
    publishedAt: null,
    endpoint: "/api/v1/profile/opened",
    className: "link",
  };
  const { rerender } = render(<SourceLink {...props}>Original</SourceLink>);
  const link = screen.getByRole("link");
  expect(link.getAttribute("href")).toBe(props.url);
  expect(link.getAttribute("target")).toBe("_blank");
  fireEvent(link, new MouseEvent("auxclick", { button: 2, bubbles: true }));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(link);
  await screen.findByRole("status");
  expect(screen.getByRole("status").textContent).toContain("Could not save");
  fireEvent(link, new MouseEvent("auxclick", { button: 1, bubbles: true }));
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(send).toHaveBeenCalledWith(
    props.endpoint,
    expect.objectContaining({
      credentials: "include",
      method: "PUT",
      body: JSON.stringify({ jobId: "first", publishedAt: null }),
    }),
  );
  rerender(
    <SourceLink {...props} opened>
      Original
    </SourceLink>,
  );
  expect(screen.getByText("Opened")).toBeTruthy();
  fireEvent.click(link);
  expect(send).toHaveBeenCalledTimes(2);
});
