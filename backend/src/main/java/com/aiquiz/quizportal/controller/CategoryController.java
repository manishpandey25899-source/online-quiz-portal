package com.aiquiz.quizportal.controller;

import com.aiquiz.quizportal.entity.Category;
import com.aiquiz.quizportal.repository.CategoryRepository;
import com.aiquiz.quizportal.repository.QuestionRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/categories")
public class CategoryController {

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private QuestionRepository questionRepository;

    @GetMapping
    public List<Category> getAllCategories() {
        return categoryRepository.findAll();
    }

    @PostMapping
    public ResponseEntity<?> createCategory(@RequestBody Category category) {
        if (category == null || category.getCategoryName() == null || category.getCategoryName().trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Category name is required."));
        }
        String name = category.getCategoryName().trim();
        boolean exists = categoryRepository.findAll().stream()
                .anyMatch(c -> c.getCategoryName() != null && c.getCategoryName().equalsIgnoreCase(name));
        if (exists) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", "Category already exists."));
        }
        Category created = new Category();
        created.setCategoryName(name);
        return ResponseEntity.status(HttpStatus.CREATED).body(categoryRepository.save(created));
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> updateCategory(@PathVariable Integer id, @RequestBody Category category) {
        if (category == null || category.getCategoryName() == null || category.getCategoryName().trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Category name is required."));
        }
        Optional<Category> opt = categoryRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Category not found."));
        }
        Category existing = opt.get();
        existing.setCategoryName(category.getCategoryName().trim());
        return ResponseEntity.ok(categoryRepository.save(existing));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteCategory(@PathVariable Integer id) {
        if (!categoryRepository.existsById(id)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", "Category not found."));
        }
        if (!questionRepository.findByCategoryId(id).isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "message", "Cannot delete category that still contains questions. Move or delete questions first."
            ));
        }
        categoryRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("message", "Category deleted successfully."));
    }
}
