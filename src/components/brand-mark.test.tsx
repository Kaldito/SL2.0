import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AuthScreen } from "@/components/auth-screen";
import { BrandLockup, BrandMark } from "@/components/brand-mark";
import { emitBrandPulse, resetBrandPulse } from "@/lib/brand-pulse";

afterEach(() => {
  resetBrandPulse();
});

test("BrandLockup preserva el nombre accesible SL2.0 y refleja vista y termodinámica de campaña", () => {
  const { container, rerender } = render(<BrandLockup view="profile" hasMain={false} hasSecondary={false} />);
  expect(screen.getByText("SL2.0")).toBeTruthy();

  const stage = container.querySelector(".brand-stage")!;
  expect(stage.getAttribute("data-view")).toBe("profile");
  expect(stage.getAttribute("data-has-main")).toBe("false");
  expect(stage.getAttribute("data-has-secondary")).toBe("false");

  rerender(<BrandLockup view="discover" hasMain hasSecondary />);
  expect(stage.getAttribute("data-view")).toBe("discover");
  expect(stage.getAttribute("data-has-main")).toBe("true");
  expect(stage.getAttribute("data-has-secondary")).toBe("true");
  expect(stage.getAttribute("data-sheen")).toBe("true");
});

test("BrandMark reacciona a pulsos globales (supernova, lock-teal, oracle, veto) y a proximidad magnética 3D", () => {
  const { container } = render(<BrandMark variant="shell" view="profile" />);
  const stage = container.querySelector<HTMLDivElement>(".brand-stage")!;

  act(() => {
    emitBrandPulse("supernova");
  });
  expect(stage.getAttribute("data-pulse")).toBe("supernova");

  act(() => {
    emitBrandPulse("lock-teal");
  });
  expect(stage.getAttribute("data-pulse")).toBe("lock-teal");

  stage.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 40,
      height: 40,
      right: 40,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;

  fireEvent.pointerMove(stage, { clientX: 35, clientY: 10 });
  expect(stage.getAttribute("data-tracking")).toBe("true");
  expect(stage.style.getPropertyValue("--brand-ry")).not.toBe("0deg");

  fireEvent.pointerLeave(stage);
  expect(stage.getAttribute("data-tracking")).toBeNull();
  expect(stage.style.getPropertyValue("--brand-ry")).toBe("0deg");
});

test("AuthScreen activa ignición en frío y pasa a baliza sonar durante el inicio de sesión", () => {
  const { container, rerender } = render(
    <AuthScreen loggingIn={false} busy={false} dark onToggleTheme={() => {}} onLogin={() => {}} />,
  );
  expect(screen.getByRole("heading", { name: "SL2.0" })).toBeTruthy();

  const stage = container.querySelector(".brand-stage")!;
  expect(stage.getAttribute("data-boot")).toBe("true");
  expect(stage.getAttribute("data-beacon")).toBeNull();

  rerender(<AuthScreen loggingIn busy={false} dark onToggleTheme={() => {}} onLogin={() => {}} />);
  expect(stage.getAttribute("data-beacon")).toBe("true");
});
