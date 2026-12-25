export const kinds = ["timeObservation", "timeConstraint", "durationObservation", "durationConstraint"];
export const isDuration = kind => kind.startsWith("duration");
export const isConstraint = kind => kind.endsWith("Constraint");
