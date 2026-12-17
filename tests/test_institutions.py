import unittest
from blacklight.institutions import university_countries, combine_countries


class InstitutionTests(unittest.TestCase):
    def test_joint_paper_does_not_assign_coauthor_countries_to_each_school(self):
        work = {'authorships': [{'institutions': [
            {'display_name': 'US University', 'type': 'education', 'country_code': 'US'},
            {'display_name': 'French University', 'type': 'education', 'country_code': 'FR'},
            {'display_name': 'Company', 'type': 'company', 'country_code': 'FR'}]}]}
        self.assertEqual(university_countries([work]), {'US University': ['US'], 'French University': ['FR']})

    def test_country_metadata_merges_without_losing_previous_schools(self):
        self.assertEqual(combine_countries({'School': ['US'], 'Previous': ['JP']}, {'School': ['US', 'GB']}),
                         {'School': ['GB', 'US'], 'Previous': ['JP']})
