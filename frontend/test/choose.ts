import { fireEvent, screen } from "@testing-library/react";

/** Simulate a pointer selection, including the press that precedes the click. */
export function choose(label: string, value: string) {
  fireEvent.click(screen.getByLabelText(label));
  const option = screen.getByRole("option", { name: value });
  fireEvent.pointerDown(option, { pointerType: "mouse" });
  fireEvent.click(option);
}
