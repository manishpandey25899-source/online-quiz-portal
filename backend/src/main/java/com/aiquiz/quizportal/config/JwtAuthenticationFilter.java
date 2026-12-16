package com.aiquiz.quizportal.config;

import com.aiquiz.quizportal.entity.User;
import com.aiquiz.quizportal.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Optional;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    @Autowired
    private JwtUtil jwtUtil;

    @Autowired
    private UserRepository userRepository;

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {

        String jwt = extractJwtFromRequest(request);

        if (StringUtils.hasText(jwt) && jwtUtil.validateToken(jwt)) {
            Integer userId = null;
            try {
                userId = jwtUtil.getUserIdFromToken(jwt);
            } catch (Exception ex) {
                logger.debug("Could not extract userId from JWT", ex);
            }

            if (userId != null && SecurityContextHolder.getContext().getAuthentication() == null) {
                Optional<User> userOptional;
                try {
                    // Check current user status and role directly in the live database
                    // This guarantees that revoked roles or disabled accounts take effect immediately!
                    userOptional = userRepository.findById(userId);
                } catch (DataAccessException ex) {
                    logger.warn("Database error while verifying authenticated user during request", ex);
                    response.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
                    response.setContentType("application/json");
                    response.getWriter().write("{\"error\":\"Service Unavailable\",\"message\":\"Temporary database connectivity issue. Please retry.\"}");
                    return;
                } catch (Exception ex) {
                    logger.debug("Could not set user authentication in security context", ex);
                    userOptional = Optional.empty();
                }

                if (userOptional.isPresent()) {
                    User user = userOptional.get();
                    UserPrincipal principal = new UserPrincipal(user);

                    if (principal.isEnabled()) {
                        UsernamePasswordAuthenticationToken authentication =
                                new UsernamePasswordAuthenticationToken(
                                        principal,
                                        null,
                                        principal.getAuthorities()
                                );

                        authentication.setDetails(
                                new WebAuthenticationDetailsSource().buildDetails(request)
                        );

                        SecurityContextHolder.getContext().setAuthentication(authentication);
                    }
                }
            }
        }

        filterChain.doFilter(request, response);
    }

    private String extractJwtFromRequest(HttpServletRequest request) {
        // Strictly inspects the standard Authorization: Bearer <token> header.
        // Never accepts JWTs from URL query parameters or paths to prevent leakage.
        String bearerToken = request.getHeader("Authorization");
        if (StringUtils.hasText(bearerToken) && bearerToken.startsWith("Bearer ")) {
            return bearerToken.substring(7);
        }
        return null;
    }
}
