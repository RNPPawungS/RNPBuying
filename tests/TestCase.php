<?php
namespace Tests;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        $app = parent::createApplication();
        // RefreshDatabase must never reset the live purchasing database.
        $database = $app->make('db')->connection()->selectOne('select current_database() as name')->name;
        if ($database === 'rnp_buying') {
            throw new \RuntimeException('Use a dedicated PostgreSQL test database for PHPUnit.');
        }
        return $app;
    }
}
