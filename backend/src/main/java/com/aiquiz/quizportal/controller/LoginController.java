package com.aiquiz.quizportal.controller;

import com.aiquiz.quizportal.config.JwtUtil;
import com.aiquiz.quizportal.config.UserPrincipal;
import com.aiquiz.quizportal.entity.User;
import com.aiquiz.quizportal.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/auth")
public class LoginController {

    private static final Pattern PASSWORD_PATTERN =
            Pattern.compile("^(?=.*[A-Za-z])(?=.*\\d).{8,64}$");

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JwtUtil jwtUtil;

    @PostMapping("/login")
    public ResponseEntity<?> loginUser(@RequestBody User user) {

        if (user == null || user.getEmail() == null || user.getPassword() == null) {
            return ResponseEntity
                    .status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("message", "Email and password are required."));
        }

        String email = user.getEmail().trim().toLowerCase();
        User dbUser = userRepository.findByEmail(email);

        if (dbUser == null) {
            return ResponseEntity
                    .status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Invalid Email or Password"));
        }

        if (Boolean.FALSE.equals(dbUser.getEnabled())) {
            return ResponseEntity
                    .status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Your account has been disabled by an administrator."));
        }

        String dbPassword = dbUser.getPassword();
        boolean passwordMatches = false;

        // Check if password is an existing BCrypt hash ($2a$, $2b$, or $2y$)
        if (dbPassword != null && (dbPassword.startsWith("$2a$") || dbPassword.startsWith("$2b$") || dbPassword.startsWith("$2y$"))) {
            passwordMatches = passwordEncoder.matches(user.getPassword(), dbPassword);
        } else if (dbPassword != null && dbPassword.equals(user.getPassword())) {
            // Legacy plaintext password matched -> upgrade to BCrypt in database
            dbUser.setPassword(passwordEncoder.encode(user.getPassword()));
            userRepository.save(dbUser);
            passwordMatches = true;
        }

        if (!passwordMatches) {
            return ResponseEntity
                    .status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Invalid Email or Password"));
        }

        // Generate JWT token
        String token = jwtUtil.generateToken(dbUser.getId(), dbUser.getEmail(), dbUser.getRole(), dbUser.getName());

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("token", token);
        response.put("id", dbUser.getId());
        response.put("name", dbUser.getName());
        response.put("email", dbUser.getEmail());
        response.put("role", dbUser.getRole());

        Map<String, Object> userPayload = new LinkedHashMap<>();
        userPayload.put("id", dbUser.getId());
        userPayload.put("name", dbUser.getName());
        userPayload.put("email", dbUser.getEmail());
        userPayload.put("role", dbUser.getRole());
        response.put("user", userPayload);

        return ResponseEntity.ok(response);
    }

    @GetMapping("/me")
    public ResponseEntity<?> getCurrentUser(@AuthenticationPrincipal UserPrincipal principal) {
        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Authentication required."));
        }
        Optional<User> opt = userRepository.findById(principal.getId());
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "User not found."));
        }
        User u = opt.get();
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("id", u.getId());
        profile.put("name", u.getName());
        profile.put("email", u.getEmail());
        profile.put("role", u.getRole());
        profile.put("enabled", !Boolean.FALSE.equals(u.getEnabled()));
        profile.put("createdAt", u.getCreatedAt());
        return ResponseEntity.ok(profile);
    }

    @PostMapping("/change-password")
    public ResponseEntity<?> changePassword(
            @RequestBody Map<String, String> body,
            @AuthenticationPrincipal UserPrincipal principal
    ) {
        if (principal == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Authentication required."));
        }

        String currentPassword = body != null ? body.get("currentPassword") : null;
        String newPassword = body != null ? body.get("newPassword") : null;

        if (currentPassword == null || currentPassword.isEmpty() || newPassword == null || newPassword.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Current password and new password are required."));
        }

        if (!PASSWORD_PATTERN.matcher(newPassword).matches()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "New password must be 8-64 characters and include at least one letter and one number."
            ));
        }

        Optional<User> opt = userRepository.findById(principal.getId());
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "User not found."));
        }

        User dbUser = opt.get();
        if (!passwordEncoder.matches(currentPassword, dbUser.getPassword())) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", "Current password is incorrect."));
        }

        dbUser.setPassword(passwordEncoder.encode(newPassword));
        userRepository.save(dbUser);

        return ResponseEntity.ok(Map.of("message", "Password updated successfully."));
    }
}
