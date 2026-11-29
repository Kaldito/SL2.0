export type Slot = "main" | "secondary";

/** Se guarda en el servidor. `banned` no vuelve a salir en las tiradas. */
export type Pick = { appid: number; status: Slot | "banned" | "completed" };
