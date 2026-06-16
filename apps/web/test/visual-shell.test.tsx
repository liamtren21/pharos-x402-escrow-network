// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import App from "../src/App.js";

let previousEthereumDescriptor: PropertyDescriptor | undefined;
let replacedEthereum = false;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (replacedEthereum) {
    if (previousEthereumDescriptor) {
      Object.defineProperty(window, "ethereum", previousEthereumDescriptor);
    } else {
      Reflect.deleteProperty(window, "ethereum");
    }
    previousEthereumDescriptor = undefined;
    replacedEthereum = false;
  }
});

describe("visual shell", () => {
  it("renders demo shell with decorative backdrop and switches modes without wallet access", () => {
    const walletRequest = vi.fn();
    previousEthereumDescriptor = Object.getOwnPropertyDescriptor(window, "ethereum");
    replacedEthereum = true;
    Object.defineProperty(window, "ethereum", {
      configurable: true,
      value: { request: walletRequest },
    });

    const { container } = render(<App />);

    const shell = container.querySelector(".app-shell");
    expect(shell?.getAttribute("data-mode")).toBe("demo");

    const backdrop = container.querySelector(".network-backdrop");
    expect(backdrop?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll(".topology-node").length).toBeGreaterThan(5);
    expect(screen.getByRole("group", { name: "Dashboard mode" })).toBeTruthy();
    expect(
      screen.getByRole("region", { name: "Protocol execution canvas" }),
    ).toBeTruthy();
    const route = container.querySelector(".protocol-route");
    expect(route?.getAttribute("aria-hidden")).toBe("true");
    expect(route?.querySelectorAll(".protocol-route-segment")).toHaveLength(5);
    expect(container.querySelectorAll(".protocol-canvas .flow-connector")).toHaveLength(0);
    expect(container.querySelector(".demo-telemetry-rail .demo-metrics")).toBeTruthy();

    const interactiveButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Interactive",
    );
    fireEvent.click(interactiveButton!);

    expect(shell?.getAttribute("data-mode")).toBe("interactive");
    expect(screen.getByRole("complementary", { name: "Client command rail" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Escrow lifecycle route" })).toBeTruthy();
    expect(
      screen.getByRole("complementary", { name: "Settlement evidence rail" }),
    ).toBeTruthy();
    expect(walletRequest).not.toHaveBeenCalled();
  });
});
