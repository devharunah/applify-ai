import { type FilterJob, filterJob, titleMatches } from "../filters";

const answers = {
  work_countries: "Kenya, Uganda",
  preferred_locations: "",
  work_mode: "Any",
  target_roles: "Software Engineer, Backend Engineer",
  min_salary: "60000",
  salary_currency: "USD",
  excluded_companies: "Brightpath Labs\nExample Corp",
};

const job = (overrides: Partial<FilterJob> = {}): FilterJob => ({
  title: "Senior Backend Engineer",
  location: "Remote",
  remote: true,
  payMax: null,
  payCurrency: null,
  companyName: "Fernhill",
  ...overrides,
});

describe("filterJob", () => {
  it("passes a remote job that fits", () => {
    expect(filterJob(job(), answers)).toBe("pass");
  });

  describe("excluded companies", () => {
    it("drops a company on the never-apply list, whatever the capitals", () => {
      expect(filterJob(job({ companyName: "BRIGHTPATH LABS" }), answers)).toBe("excluded_company");
      expect(filterJob(job({ companyName: "Example Corp Ltd" }), answers)).toBe("excluded_company");
    });
  });

  describe("job title", () => {
    it("drops titles that share nothing with the wanted roles", () => {
      expect(filterJob(job({ title: "Staff Nurse" }), answers)).toBe("title");
      expect(filterJob(job({ title: "Senior Marketing Manager" }), answers)).toBe("title");
    });

    it("does not count level words as a match", () => {
      expect(titleMatches("Senior Accountant", ["Senior Software Engineer"])).toBe(false);
      expect(titleMatches("Software Developer II", ["Software Engineer"])).toBe(true);
    });

    it("tells a software engineer apart from other kinds of engineer", () => {
      const roles = ["Software Engineer"];
      expect(titleMatches("Deployed Software Engineer", roles)).toBe(false);
      expect(titleMatches("Forward Deployed Engineer", roles)).toBe(false);
      expect(titleMatches("Machine Learning Engineer", roles)).toBe(false);
      expect(titleMatches("Data Engineer", roles)).toBe(false);
      expect(titleMatches("Senior Software Engineer, Payments", roles)).toBe(true);
      expect(titleMatches("Software Engineer (Remote, EMEA)", roles)).toBe(true);
      expect(titleMatches("Senior Full-Stack Engineer", roles)).toBe(true);
      expect(titleMatches("Backend Engineer - Platform", roles)).toBe(true);
    });

    it("needs the kind of developer a role names, wherever the title puts it", () => {
      const roles = ["Frontend Developer", "React Developer"];
      expect(titleMatches("Senior Front-End Engineer", roles)).toBe(true);
      expect(titleMatches("Software Engineer, Frontend", roles)).toBe(true);
      expect(titleMatches("React.js Developer", roles)).toBe(true);
      expect(titleMatches("Backend Engineer", roles)).toBe(false);
      expect(titleMatches("Frontend Designer", roles)).toBe(false);
    });

    it("matches roles without an engineer word on all their words", () => {
      expect(titleMatches("Senior Product Designer", ["Product Designer"])).toBe(true);
      expect(titleMatches("Product Manager", ["Product Designer"])).toBe(false);
    });

    it("passes everything when no roles were given", () => {
      expect(titleMatches("Anything At All", [])).toBe(true);
    });
  });

  describe("remote or on-site", () => {
    it("drops office jobs for someone who wants remote only", () => {
      const remoteOnly = { ...answers, work_mode: "Remote only" };
      expect(filterJob(job({ remote: false, location: "Nairobi, Kenya" }), remoteOnly)).toBe(
        "work_mode",
      );
      expect(filterJob(job(), remoteOnly)).toBe("pass");
    });

    it("drops remote jobs for someone who wants on-site", () => {
      expect(filterJob(job(), { ...answers, work_mode: "On-site" })).toBe("work_mode");
    });
  });

  describe("location", () => {
    it("passes an office job in a country they can work in", () => {
      expect(filterJob(job({ remote: false, location: "Nairobi, Kenya" }), answers)).toBe("pass");
    });

    it("drops an office job somewhere they did not list", () => {
      expect(filterJob(job({ remote: false, location: "San Francisco, CA" }), answers)).toBe(
        "location",
      );
      expect(filterJob(job({ remote: false, location: "London, United Kingdom" }), answers)).toBe(
        "location",
      );
    });

    it("drops a remote job tied to another country, but not plain or regional remote", () => {
      expect(filterJob(job({ location: "Remote - Canada" }), answers)).toBe("location");
      expect(filterJob(job({ location: "Remote (US)" }), answers)).toBe("location");
      expect(filterJob(job({ location: "Remote - Kenya" }), answers)).toBe("pass");
      expect(filterJob(job({ location: "Remote, EMEA" }), answers)).toBe("pass");
    });

    it("accepts a preferred city", () => {
      const withCity = { ...answers, preferred_locations: "Berlin" };
      expect(filterJob(job({ remote: false, location: "Berlin" }), withCity)).toBe("pass");
    });

    it("passes when the job gives no location", () => {
      expect(filterJob(job({ remote: false, location: null }), answers)).toBe("pass");
    });

    it("understands short country names both ways", () => {
      const us = { ...answers, work_countries: "USA" };
      expect(filterJob(job({ remote: false, location: "Austin, United States" }), us)).toBe("pass");
    });
  });

  describe("pay", () => {
    it("drops a job whose top salary is under the minimum", () => {
      expect(filterJob(job({ payMax: 55000, payCurrency: "USD" }), answers)).toBe("pay");
    });

    it("passes when pay is unpublished, high enough, or in another currency", () => {
      expect(filterJob(job({ payMax: null }), answers)).toBe("pass");
      expect(filterJob(job({ payMax: 95000, payCurrency: "USD" }), answers)).toBe("pass");
      expect(filterJob(job({ payMax: 32000, payCurrency: "GBP" }), answers)).toBe("pass");
    });

    it("has no pay rule when no minimum was given", () => {
      expect(
        filterJob(job({ payMax: 1000, payCurrency: "USD" }), { ...answers, min_salary: "" }),
      ).toBe("pass");
    });
  });
});
