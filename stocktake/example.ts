// These fictional records match the Agency Kit stocktake example.
export const sample = {
  "expected": "SKU,Location,Expected\nLAMP-204,East,12\nLAMP-204,West,7\nDESK-110,East,3\nTRAY-040,West,6\nHOOK-007,East,20\nBOWL-026,West,0\n00124,East,8\nVase-102,West,4\nMAT-012,West,7\n",
  "counted": "SKU,Location,Counted\nLAMP-204,East,10\nLAMP-204,West,9\nDESK-110,East,0\nTRAY-040,West,\nBOWL-026,West,0\n124,East,8\nVASE-102,West,4\nRUG-308,East,3\nMAT-012,West,7\n"
} as const
