package main

import (
	"archive/tar"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// tarFolder packs a folder structure recursively into a tar archive (no compression, extremely fast)
func tarFolder(source string, target string) error {
	tarFile, err := os.Create(target)
	if err != nil {
		return err
	}
	defer tarFile.Close()

	tw := tar.NewWriter(tarFile)
	defer tw.Close()

	info, err := os.Stat(source)
	if err != nil {
		return err
	}

	var baseDir string
	if info.IsDir() {
		baseDir = filepath.Base(source)
	}

	err = filepath.Walk(source, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}

		header, err := tar.FileInfoHeader(info, "")
		if err != nil {
			return err
		}

		// Determine relative path
		if baseDir != "" {
			rel, err := filepath.Rel(source, path)
			if err != nil {
				return err
			}
			if rel == "." {
				return nil
			}
			header.Name = filepath.ToSlash(filepath.Join(baseDir, rel))
		} else {
			header.Name = filepath.ToSlash(filepath.Base(path))
		}

		if info.IsDir() {
			header.Name += "/"
		}

		err = tw.WriteHeader(header)
		if err != nil {
			return err
		}

		if info.IsDir() {
			return nil
		}

		file, err := os.Open(path)
		if err != nil {
			return err
		}
		defer file.Close()

		_, err = io.Copy(tw, file)
		return err
	})
	return err
}

// untarFolder unpacks a tar archive sequentially into the target directory (extremely fast, zero seek required)
func untarFolder(archive string, target string) error {
	tarFile, err := os.Open(archive)
	if err != nil {
		return err
	}
	defer tarFile.Close()

	tr := tar.NewReader(tarFile)

	for {
		header, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}

		// Security check: prevent directory traversal attacks
		cleanedName := filepath.Clean(header.Name)
		if strings.HasPrefix(cleanedName, "..") || strings.HasPrefix(cleanedName, "/") {
			continue
		}

		targetPath := filepath.Join(target, cleanedName)
		info := header.FileInfo()

		if info.IsDir() {
			err = os.MkdirAll(targetPath, 0755)
			if err != nil {
				return err
			}
			continue
		}

		// Ensure parent directories exist
		err = os.MkdirAll(filepath.Dir(targetPath), 0755)
		if err != nil {
			return err
		}

		// Create file with exact original permissions
		file, err := os.OpenFile(targetPath, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, info.Mode())
		if err != nil {
			return err
		}

		_, err = io.Copy(file, tr)
		file.Close()
		if err != nil {
			return err
		}
	}
	return nil
}
