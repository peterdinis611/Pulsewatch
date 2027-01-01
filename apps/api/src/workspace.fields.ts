import { Parent, ResolveField, Resolver } from "@nestjs/graphql";

@Resolver("Workspace")
export class WorkspaceFieldsResolver {
  @ResolveField("hasPublicLogo")
  hasPublicLogo(@Parent() workspace: { publicLogo?: Uint8Array | Buffer | null; hasPublicLogo?: boolean }) {
    if (typeof workspace.hasPublicLogo === "boolean") {
      return workspace.hasPublicLogo;
    }
    return Boolean(workspace.publicLogo && workspace.publicLogo.length > 0);
  }
}
