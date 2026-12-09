/** Managed forward 490 transport uses the fixed project registrar. */
import {
  createManagedRegistrarSubmission,
  requireManagedRegistrarPolicy,
} from "./world-v2-managed-registrar.mjs";
import { runForward490ProtectedInstallation } from "./run-world-v2-season1-490-forward-install.mjs";

export { managedCredentialDomain } from "./world-v2-managed-registrar.mjs";
export const forward490ManagedRegistrar = null;

export function requireForward490ManagedPolicy(managed, registration) {
  return requireManagedRegistrarPolicy(
    managed,
    registration,
    registration?.manifestRegistration?.publicKeyPem,
  );
}

export async function runForward490ManagedInstallation({
  managed = forward490ManagedRegistrar,
  registration,
  os,
  world,
  bundle,
  sourceRoot,
  openIndependentReader,
  acquireCredential,
  request,
}) {
  const transport = createManagedRegistrarSubmission({
    purpose: "forward-490",
    managed,
    registration,
    issuerPublicKeyPem: registration?.manifestRegistration?.publicKeyPem,
    authorizationExpiresAt: bundle?.manifest?.expiresAt,
    acquireCredential,
    request,
  });
  try {
    return await runForward490ProtectedInstallation({
      sourceRoot,
      registration,
      os,
      world,
      bundle,
      openIndependentReader,
      async verifyExecutor(claims) {
        await transport.authorize(claims);
        return {
          policySha256: registration.executorPolicySha256,
          operation: "INSTALL_SEASON1_490_SCHEMA_AND_REGISTER_ONE_PERMIT",
          login: managed.policy.registrarLogin,
          targetSha256: claims.targetSha256,
        };
      },
      executeTopLevel: transport.submit,
    });
  } finally {
    transport.clear();
  }
}
