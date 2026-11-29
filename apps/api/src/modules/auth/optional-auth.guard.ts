import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * 可选认证守卫
 * 未提供 Token 时允许匿名访问；提供了 Token 就必须通过认证。
 * 适用于公开接口但需要可选获取用户信息的场景（如排行榜的"我的排名"）
 */
@Injectable()
export class OptionalAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    if (
      !context.switchToHttp().getRequest<{ headers: { authorization?: string } }>().headers
        .authorization
    )
      return true;
    return super.canActivate(context);
  }

  handleRequest<TUser = { id: string; email: string }>(
    err: Error | null,
    user: TUser | false,
  ): TUser | undefined {
    // 返回 401，让客户端触发 Token 刷新，不把失效会话静默降级为匿名。
    if (err || !user) {
      throw new UnauthorizedException('登录已过期或无效，请刷新登录');
    }
    return user;
  }
}
