import type { StateMachineDocument } from "../types/graph";

const REFERENCE_PREFIX = "state-machine-reference:";

export function openReferenceWindow(doc: StateMachineDocument, regionId?: string, registryNamespace?: string): boolean {
    const id = crypto.randomUUID();
    const key = REFERENCE_PREFIX + id;

    sessionStorage.setItem(key, JSON.stringify(regionId ? { ...doc, navigation: { rootId: regionId, depth: null, showExternalConnections: true } } : doc));

    if (registryNamespace) sessionStorage.setItem(key + ":registry", registryNamespace);

    const url = new URL(window.location.href);
    // A reference opened from a generated preview must not re-import the parent preview.
    url.searchParams.delete("converted");
    url.searchParams.set("reference", id);

    try {
        const child = window.open(
            url.toString(),
            "_blank",
            "popup,width=1000,height=700"
        );

        return child !== null;
    } finally {
        sessionStorage.removeItem(key);
        sessionStorage.removeItem(key + ":registry");
    }
}

export function loadReferenceWindow(): string | null {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("reference");

    if (!id) return null;

    return sessionStorage.getItem(REFERENCE_PREFIX + id);
}

export function isReferenceWindow(): boolean {
    return new URLSearchParams(window.location.search).has("reference");
}
/** The popup inherits sessionStorage at window.open; this is not serialized in project files. */
export function loadReferenceRegistryNamespace(): string | undefined {
    const id = new URLSearchParams(window.location.search).get("reference");
    return id ? sessionStorage.getItem(REFERENCE_PREFIX + id + ":registry") ?? undefined : undefined;
}
