// @vitest-environment jsdom
import { choose } from "./choose";
import { fireEvent, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Toolbar } from "../src/features/vacancies/filters/toolbar";
import ErrorPage from "../src/app/error";
import AccountError from "../src/app/account/error";
import VacancyError from "../src/app/jobs/[id]/error";
import Missing from "../src/app/not-found";
import MissingPreview from "../src/app/account/not-found";
import MissingProfile from "../src/app/account/profile/not-found";
import MissingJob from "../src/app/jobs/[id]/not-found";
import Loading from "../src/app/loading";
import ListLoading from "../src/app/account/loading";
import ProfileLoading from "../src/app/account/profile/loading";
import JobLoading from "../src/app/jobs/[id]/loading";
import { DetailSkeleton } from "../src/features/vacancies/detail/skeleton";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("submits filter changes and search clearing but waits for Enter during typing", () => {
  const submit = vi
    .spyOn(HTMLFormElement.prototype, "requestSubmit")
    .mockImplementation(() => {});
  const { rerender } = render(<Toolbar query={new URLSearchParams()} />);
  const toggle = screen.getByRole("button", { name: "Filters" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  const search = screen.getByLabelText("Search vacancies");
  fireEvent.change(search, { target: { value: "React" } });
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(search, { target: { value: "" } });
  choose("Any score", "50+ points");
  const form = screen.getByRole("search") as HTMLFormElement;
  expect(new FormData(form).get("minScore")).toBe("50");
  expect(submit).toHaveBeenCalledTimes(2);
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  rerender(
    <Toolbar query={new URLSearchParams("sort=newest&q=Vue&minScore=60")} />,
  );
  expect(screen.getByDisplayValue("Vue")).toBeTruthy();
  expect(screen.getByText("60+ points")).toBeTruthy();
  expect(screen.getByText("Newest first")).toBeTruthy();
});

it.each([ErrorPage, AccountError, VacancyError])(
  "hides server errors and retries the affected segment",
  (Component) => {
    const retry = vi.fn();
    render(<Component error={new Error("internal detail")} retry={retry} />);
    expect(screen.getByRole("alert").textContent).not.toContain(
      "internal detail",
    );
    fireEvent.click(screen.getByText("Try again"));
    expect(retry).toHaveBeenCalledOnce();
  },
);

it.each([Missing, MissingPreview, MissingProfile, MissingJob])(
  "offers a recovery link from missing content",
  (Component) => {
    render(<Component />);
    expect(screen.getByText("404")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/account");
  },
);

it.each([Loading, ListLoading, JobLoading, ProfileLoading, DetailSkeleton])(
  "announces loading and draws motion-safe placeholders",
  (Component) => {
    const { container } = render(<Component />);
    expect(screen.getByRole("status").textContent).toMatch(/Loading/);
    expect(
      container.querySelectorAll('[class*="motion-safe:animate-pulse"]').length,
    ).toBeGreaterThan(2);
  },
);
