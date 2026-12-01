import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { MeController } from './me.controller.js';
describe('MeController', () => {
 const users={provisionOrSync:jest.fn<(...args: any[]) => Promise<any>>()}; const controller=new MeController(users as any);
 beforeEach(()=>users.provisionOrSync.mockReset());
 it('provisions and returns persisted profile using only a verified email claim',async()=>{
 users.provisionOrSync.mockResolvedValue({user_id:'db-id',identity_subject:'oidc-user-123',display_name:'Learner',status:'active'});
 const request={auth:{sub:'oidc-user-123',email:'learner@example.test',email_verified:true,name:'Learner'}} as any;
 await expect(controller.getCurrentUser(request)).resolves.toEqual({user_id:'db-id',identity_subject:'oidc-user-123',display_name:'Learner',status:'active'});
 expect(users.provisionOrSync).toHaveBeenCalledWith('oidc-user-123','learner@example.test','Learner');
 });
 it('does not sync an email claim unless the provider marks it verified',async()=>{
 users.provisionOrSync.mockResolvedValue({user_id:'db-id',identity_subject:'oidc-user-123',display_name:'Learner',status:'active'});
 const request={auth:{sub:'oidc-user-123',email:'unverified@example.test',email_verified:false,name:'Learner'}} as any;
 await controller.getCurrentUser(request);
 expect(users.provisionOrSync).toHaveBeenCalledWith('oidc-user-123',undefined,'Learner');
 });
 it('does not sync email when the verification claim is absent',async()=>{
 users.provisionOrSync.mockResolvedValue({user_id:'db-id',identity_subject:'oidc-user-123',display_name:'Learner',status:'active'});
 const request={auth:{sub:'oidc-user-123',email:'unknown@example.test',name:'Learner'}} as any;
 await controller.getCurrentUser(request);
 expect(users.provisionOrSync).toHaveBeenCalledWith('oidc-user-123',undefined,'Learner');
 });
 it('rejects missing authentication context',async()=>{
 await expect(controller.getCurrentUser({auth:undefined} as any)).rejects.toThrow(UnauthorizedException);
 expect(users.provisionOrSync).not.toHaveBeenCalled();
 });
});
