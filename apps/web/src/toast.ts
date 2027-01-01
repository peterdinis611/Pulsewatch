import { sileo } from "sileo";

function fill(): string {
  return document.documentElement.dataset.theme === "dark" ? "#343a46" : "#ffffff";
}

export const notify = {
  success(title: string, description?: string) {
    return sileo.success({ title, description, fill: fill(), roundness: 22 });
  },
  error(title: string, description?: string) {
    return sileo.error({ title, description, fill: fill(), roundness: 22 });
  },
  warning(title: string, description?: string) {
    return sileo.warning({ title, description, fill: fill(), roundness: 22 });
  },
  info(title: string, description?: string) {
    return sileo.info({ title, description, fill: fill(), roundness: 22 });
  },
  action(title: string, description: string, buttonTitle: string, onClick: () => void) {
    return sileo.action({
      title,
      description,
      fill: fill(),
      roundness: 22,
      button: { title: buttonTitle, onClick },
    });
  },
};

export async function copyText(value: string, label: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
    } else {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "true");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.append(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      if (!copied) {
        throw new Error("copy failed");
      }
    }
    notify.success(`${label} skopírované`);
  } catch {
    notify.error("Kopírovanie zlyhalo");
  }
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}
