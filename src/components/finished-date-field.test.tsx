import { useState } from "react";
import { expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { FinishedDateField } from "@/components/finished-date-field";
import type { FinishedWhen } from "@/lib/picks";

function Field() {
  const [when, setWhen] = useState<FinishedWhen>({ when: "date", day: "2024-03-10" });
  return <FinishedDateField value={when} onChange={setWhen} />;
}

test("el año del calendario se puede escribir, y uno a medias regresa al que se ve", async () => {
  render(<Field />);
  fireEvent.click(screen.getByRole("button", { name: "Abrir calendario" }));
  fireEvent.click(await screen.findByRole("button", { name: "Marzo 2024" }));
  const year = screen.getByLabelText<HTMLInputElement>("Año");
  const type = (value: string) => fireEvent.change(year, { target: { value } });

  type("201");
  expect(year.value).toBe("201");
  type("2019");
  expect(screen.getByRole("button", { name: "Marzo 2019" })).toBeTruthy();

  type("20");
  fireEvent.blur(year);
  expect(year.value).toBe("2019");
  expect(year.maxLength).toBe(4);
});
