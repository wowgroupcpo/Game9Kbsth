import { Module } from '@nestjs/common';
import { AdminCurationController } from './admin-curation.controller.js';
import { GuardianLinksController } from './guardians/guardian-links.controller.js';
import { GuardianLinksService } from './guardians/guardian-links.service.js';
import { PrivacyConsentsController } from './privacy/privacy-consents.controller.js';
import { PrivacyConsentsService } from './privacy/privacy-consents.service.js';
import { HealthController } from './health.controller.js';
import { GameCatalogController } from './game-catalog.controller.js';
import { MeController } from './me.controller.js';
import { OidcAuthGuard } from './security/oidc-auth.guard.js';
import { RoleManagementController } from './security/role-management.controller.js';
import { RolesGuard } from './security/roles.guard.js';
import { RoleManagementService } from './security/role-management.service.js';
import { RolesAuthorizationService } from './security/roles-authorization.service.js';
import { UserProvisioningService } from './users/user-provisioning.service.js';

@Module({
  controllers: [
    HealthController,
    GameCatalogController,
    MeController,
    RoleManagementController,
    AdminCurationController,
    GuardianLinksController,
    PrivacyConsentsController,
  ],
  providers: [
    OidcAuthGuard,
    RolesGuard,
    RolesAuthorizationService,
    RoleManagementService,
    UserProvisioningService,
    GuardianLinksService,
    PrivacyConsentsService,
  ],
})
export class AppModule {}
