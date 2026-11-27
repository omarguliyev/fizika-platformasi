declare module "react-katex" {
  import * as React from "react"

  export function KaTeX(
    props: Record<string, unknown> & { children?: React.ReactNode },
  ): React.ReactElement | null
}
